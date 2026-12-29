// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { BUILTIN_ROLES, CAPABILITIES, isCapability, type Capability, type RoleContent } from "../shared/capabilities";
import type { Locale } from "../shared/locale";
import { can, requireCapability } from "./authorize";
import { loadRolesFile } from "./config";
import { withTransaction, type Queryable } from "./db";
import { AppError } from "./errors";
import type { Actor } from "./types";

const ADMINISTRATION: Capability[] = ["users.roles.assign", "users.manage", "roles.manage"];

/** What each user holds besides the baseline, also for inactive users. role_id is null for an individual grant. */
const HOLDINGS = `select a.user_id, c.capability_id, a.role_id, null as expires_at
  from user_role_assignments a join role_capabilities c on c.role_id = a.role_id
  union all
  select user_id, capability_id, null, expires_at from user_capabilities
  where expires_at is null or expires_at > now()`;

/**
 * Who does the work of a capability. An administrator can do all of it, but is not the person to ask or notify.
 * Community reports are the exception: administrators must learn about them.
 */
export const ADDRESSED = `select h.user_id, h.capability_id from (${HOLDINGS}) h
  join users holder on holder.id = h.user_id and holder.active = true
  where h.role_id is null or h.role_id <> 'admin' or h.capability_id = 'community.reports.read'`;

export async function syncRoles(): Promise<void> {
  const file = loadRolesFile();
  const catalogue = CAPABILITIES.map((item) => item.id);
  await withTransaction(async (tx) => {
    const administered = await hasAdministrator(tx);
    const known = new Set((await tx.query<{ id: string }>("select id from capabilities")).map((row) => row.id));
    for (const { id, label } of CAPABILITIES) {
      await tx.query(
        `insert into capabilities (id, label_ja, label_en) values ($1, $2, $3)
         on conflict (id) do update set label_ja = excluded.label_ja, label_en = excluded.label_en`,
        [id, label.ja, label.en],
      );
    }
    for (const role of file.roles) {
      await tx.query(
        `insert into roles (id, label_ja, label_en, builtin) values ($1, $2, $3, 1)
         on conflict (id) do update set label_ja = excluded.label_ja, label_en = excluded.label_en, builtin = 1
         where roles.customized = 0`,
        [role.id, role.label.ja, role.label.en],
      );
      const stored = await tx.query<{ customized: number }>("select customized from roles where id = $1", [role.id]);
      const customized = Boolean(stored[0]?.customized);
      if (!customized) {
        await tx.query(
          "delete from role_capabilities where role_id = $1 and capability_id not in (select value from json_each($2))",
          [role.id, role.capabilities],
        );
      }
      for (const capability of role.capabilities.filter((id) => !customized || !known.has(id))) {
        await tx.query("insert into role_capabilities (role_id, capability_id) values ($1, $2) on conflict do nothing", [role.id, capability]);
      }
    }
    // A role that left the file. One edited on the screen belongs to the administrators and stays.
    await tx.query(
      `delete from role_capabilities where role_id in (
         select id from roles where builtin = 1 and customized = 0 and id not in (select value from json_each($1))
       )`,
      [file.roles.map((role) => role.id)],
    );
    for (const [table, column] of [["role_capabilities", "capability_id"], ["user_capabilities", "capability_id"], ["capabilities", "id"]]) {
      await tx.query(`delete from ${table} where ${column} not in (select value from json_each($1))`, [catalogue]);
    }
    if (administered && !(await hasAdministrator(tx))) {
      throw new AppError("config/roles.yaml の変更で、権限を管理できる利用者がいなくなります", 500, "roles");
    }
  });
}

export async function loadRoles(db: Queryable, userId: string): Promise<string[]> {
  const rows = await db.query<{ role_id: string }>(
    "select role_id from user_role_assignments where user_id = $1 order by role_id",
    [userId],
  );
  return builtinFirst(rows.map((row) => row.role_id));
}

export type RoleOption = RoleContent & {
  id: string;
  /** True when the role holds one of the permissions that the lock-out rule protects. */
  administration: boolean;
  customized: boolean;
  /** What config/roles.yaml says, or null for a role that was created on the screen. */
  defaults: RoleContent | null;
};

export async function listRoleOptions(db: Queryable): Promise<RoleOption[]> {
  const rows = await db.query<{ id: string; label_ja: string; label_en: string; customized: number }>(
    "select id, label_ja, label_en, customized from roles order by label_ja, id",
  );
  const contents = await db.query<{ role_id: string; capability_id: string }>("select role_id, capability_id from role_capabilities");
  const file = loadRolesFile();
  const options = new Map(
    rows.map((row): [string, RoleOption] => {
      const held = new Set(contents.filter((item) => item.role_id === row.id).map((item) => item.capability_id));
      const capabilities = CAPABILITIES.map((item) => item.id).filter((id) => held.has(id));
      return [
        row.id,
        {
          id: row.id,
          label: { ja: row.label_ja, en: row.label_en },
          capabilities,
          administration: ADMINISTRATION.some((id) => held.has(id)),
          customized: Boolean(row.customized),
          defaults: file.roles.find((role) => role.id === row.id) ?? null,
        },
      ];
    }),
  );
  return builtinFirst([...options.keys()]).flatMap((id) => options.get(id) ?? []);
}

/** The role names of each user, by user id. */
export async function listRoleNames(db: Queryable, locale: Locale): Promise<Map<string, string>> {
  const options = await listRoleOptions(db);
  const rows = await db.query<{ user_id: string; role_id: string }>("select user_id, role_id from user_role_assignments");
  const names = new Map<string, string>();
  for (const role of options) {
    for (const { user_id } of rows.filter((row) => row.role_id === role.id)) {
      names.set(user_id, [names.get(user_id), role.label[locale]].filter(Boolean).join(" / "));
    }
  }
  return names;
}

function builtinFirst(ids: string[]): string[] {
  const builtin: readonly string[] = BUILTIN_ROLES;
  return [...builtin.filter((id) => ids.includes(id)), ...ids.filter((id) => !builtin.includes(id))];
}

export async function effectiveCapabilities(db: Queryable, userId: string): Promise<Set<Capability>> {
  const active = await db.query("select 1 from users where id = $1 and active = true", [userId]);
  if (!active[0]) return new Set();
  return new Set([...loadRolesFile().baseline, ...(await heldCapabilities(db, userId))]);
}

async function heldCapabilities(db: Queryable, userId: string): Promise<Capability[]> {
  const rows = await db.query<{ capability_id: string }>(
    `select distinct capability_id from (${HOLDINGS}) where user_id = $1`,
    [userId],
  );
  return rows.map((row) => row.capability_id).filter(isCapability);
}

export async function writeUserRoles(
  tx: Queryable,
  input: { userId: string; roles: string[]; assignedBy: string | null },
): Promise<void> {
  const { userId, roles, assignedBy } = input;
  await tx.query(
    "delete from user_role_assignments where user_id = $1 and role_id not in (select value from json_each($2))",
    [userId, roles],
  );
  for (const role of roles) {
    await tx.query(
      "insert into user_role_assignments (user_id, role_id, assigned_by) values ($1, $2, $3) on conflict do nothing",
      [userId, role, assignedBy],
    );
  }
  // Kept for recovery and display. Their check constraints accept only the builtin roles.
  const builtin = BUILTIN_ROLES.filter((role) => roles.includes(role));
  const legacy: string[] = builtin.length > 0 ? builtin : ["developer"];
  await tx.query("delete from user_roles where user_id = $1", [userId]);
  for (const role of legacy) {
    await tx.query("insert into user_roles (user_id, role) values ($1, $2)", [userId, role]);
  }
  await tx.query("update users set role = $2 where id = $1 and role not in (select value from json_each($3))", [userId, legacy[0], legacy]);
}

export async function assignRoles(tx: Queryable, actor: Actor, userId: string, requested: string[]): Promise<string[]> {
  requireCapability(actor, "users.roles.assign", "ロールを変える権限がありません");
  const roles = builtinFirst([...new Set(requested)]);
  if (roles.length === 0) throw new AppError("ロールを1つ以上選んでください", 400, "validation");
  const known = await tx.query<{ id: string }>("select id from roles where id in (select value from json_each($1))", [roles]);
  if (known.length !== roles.length) throw new AppError("ロールが不正です", 400, "validation");
  await assertWithinActor(tx, actor, userId);
  const current = await loadRoles(tx, userId);
  const given = await tx.query<{ capability_id: Capability }>(
    "select capability_id from role_capabilities where role_id in (select value from json_each($1))",
    [roles.filter((role) => !current.includes(role))],
  );
  await assertMayGive(tx, actor, given.map((row) => ({ capability: row.capability_id, expiresAt: null })));
  await writeUserRoles(tx, { userId, roles, assignedBy: actor.id });
  return roles;
}

/** What the actor holds only until a date cannot be given for longer. */
export async function assertMayGive(
  tx: Queryable,
  actor: Actor,
  given: { capability: Capability; expiresAt: string | null }[],
): Promise<void> {
  const { baseline } = loadRolesFile();
  const own = await tx.query<{ capability_id: string; expires_at: string | null }>(
    `select capability_id, expires_at from (${HOLDINGS}) where user_id = $1`,
    [actor.id],
  );
  const covered = ({ capability, expiresAt }: (typeof given)[number]) =>
    baseline.includes(capability) ||
    own.some(
      (row) =>
        row.capability_id === capability &&
        (row.expires_at === null || (expiresAt !== null && expiresAt <= row.expires_at)),
    );
  const refused = given.filter((item) => !covered(item));
  if (refused.length === 0) return;
  const unheld = refused.some((item) => !can(actor, item.capability));
  throw new AppError(unheld ? "自分が持たない権限は付与できません" : "期限のある自分の権限は、その期限より長く付与できません", 403, "forbidden");
}

/** Inactive targets count with the capabilities they get back when they are active again. */
export async function assertWithinActor(tx: Queryable, actor: Actor, userId: string): Promise<void> {
  if (actor.id === userId) return;
  if ((await heldCapabilities(tx, userId)).some((capability) => !can(actor, capability))) {
    throw new AppError("自分より強い権限を持つ利用者は変更できません", 403, "forbidden");
  }
}

async function hasAdministrator(tx: Queryable): Promise<boolean> {
  const holders = await tx.query(
    `select h.user_id from (${HOLDINGS}) h join users u on u.id = h.user_id
     where u.active = true and h.expires_at is null and h.capability_id in (select value from json_each($1))
     group by h.user_id having count(distinct h.capability_id) = $2 limit 1`,
    [ADMINISTRATION, ADMINISTRATION.length],
  );
  return Boolean(holders[0]);
}

/** Call after the change, in the same transaction. */
export async function assertAdministrationRemains(tx: Queryable, actor: Actor): Promise<void> {
  const own = await effectiveCapabilities(tx, actor.id);
  if (ADMINISTRATION.some((capability) => can(actor, capability) && !own.has(capability))) {
    throw new AppError("自分の管理権限は外せません", 400, "validation");
  }
  if (!(await hasAdministrator(tx))) throw new AppError("権限を管理できる利用者がいなくなる変更はできません", 400, "validation");
}

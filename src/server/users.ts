// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { appendAudit } from "./audit";
import { sql, withTransaction } from "./db";
import { AppError } from "./errors";
import { randomBytes } from "node:crypto";
import { devLoginPassword, hashPassword, passwordCost } from "./passwords";
import type { Actor, AuthMode, Role } from "./types";
import { hasRole } from "./workflow";

const ROLE_ORDER: Role[] = ["developer", "manager", "ospo", "legal", "admin"];

export const PORTAL_ADMIN_NAME = "Portal Admin";
const OWNER_HANDLE = "マフマフ";

export function sanitizeDisplayName(name: string): string {
  return name.includes(OWNER_HANDLE) ? PORTAL_ADMIN_NAME : name;
}

export function isPortalOperator(name: string): boolean {
  const display = sanitizeDisplayName(name);
  return display === PORTAL_ADMIN_NAME || name.includes(OWNER_HANDLE);
}

async function presentUser(row: UserRow): Promise<UserRow> {
  if (!row.name.includes(OWNER_HANDLE)) return row;
  await sql("update users set name = $1 where id = $2 and position($3 in name) > 0", [PORTAL_ADMIN_NAME, row.id, OWNER_HANDLE]);
  return { ...row, name: PORTAL_ADMIN_NAME };
}

export const DEMO_USERS = {
  tanaka: {
    id: "11111111-1111-4111-8111-111111111111",
    email: "tanaka@example.com",
    name: "Misaki Tanaka",
    role: "developer" as const,
    department: "開発部",
    manager: "suzuki" as const,
  },
  suzuki: {
    id: "22222222-2222-4222-8222-222222222222",
    email: "suzuki@example.com",
    name: "Sho Suzuki",
    role: "manager" as const,
    department: "開発部",
    manager: null,
  },
  sato: {
    id: "33333333-3333-4333-8333-333333333333",
    email: "sato@example.com",
    name: "Ren Sato",
    role: "ospo" as const,
    department: "オープンソース推進室",
    manager: null,
  },
  takahashi: {
    id: "44444444-4444-4444-8444-444444444444",
    email: "takahashi@example.com",
    name: "Aoi Takahashi",
    role: "legal" as const,
    department: "法務部",
    manager: null,
  },
  yamada: {
    id: "55555555-5555-4555-8555-555555555555",
    email: "yamada@example.com",
    name: "Ichiro Yamada",
    role: "admin" as const,
    department: "情報システム",
    manager: null,
  },
};

export type DemoUserKey = keyof typeof DEMO_USERS;

type UserRow = {
  id: string;
  email: string;
  name: string;
  role: Role;
  department: string;
  manager_id: string | null;
  password_hash: string | null;
  active: boolean;
};

let demoHash: string | null = null;

function passwordHash(): string {
  if (demoHash) return demoHash;
  const configured = devLoginPassword();
  demoHash = hashPassword(configured || randomBytes(24).toString("base64url"), passwordCost());
  return demoHash;
}

export async function insertDemoUsers(): Promise<void> {
  const hash = passwordHash();
  const ordered = [DEMO_USERS.suzuki, DEMO_USERS.sato, DEMO_USERS.takahashi, DEMO_USERS.yamada, DEMO_USERS.tanaka];
  for (const user of ordered) {
    const managerId = user.manager ? DEMO_USERS[user.manager].id : null;
    await sql(
      `insert into users (id, email, name, role, department, manager_id, password_hash)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (id) do update set name = excluded.name
       where users.email = excluded.email`,
      [user.id, user.email, user.name, user.role, user.department, managerId, hash],
    );
    await sql(
      `insert into user_roles (user_id, role) values ($1, $2) on conflict do nothing`,
      [user.id, user.role],
    );
  }
}

export async function loadRoles(userId: string, fallback: Role): Promise<Role[]> {
  const rows = await sql<{ role: Role }>("select role from user_roles where user_id = $1", [userId]);
  const roles = rows.map((row) => row.role).filter((role) => ROLE_ORDER.includes(role));
  return roles.length > 0 ? ROLE_ORDER.filter((role) => roles.includes(role)) : [fallback];
}

export function actorOf(key: DemoUserKey, extra: Partial<Actor> = {}): Actor {
  const user = DEMO_USERS[key];
  const role = extra.role ?? user.role;
  return {
    id: extra.id ?? user.id,
    email: extra.email ?? user.email,
    name: extra.name ?? user.name,
    role,
    roles: extra.roles ?? [role],
    department: extra.department ?? user.department,
    managerId: extra.managerId === undefined ? (user.manager ? DEMO_USERS[user.manager].id : null) : extra.managerId,
    viewerSub: extra.viewerSub ?? null,
    stage: extra.stage ?? "production",
    authMode: extra.authMode ?? "dev",
    realUserId: extra.realUserId ?? extra.id ?? user.id,
    canSwitchDemo: extra.canSwitchDemo ?? false,
  };
}

export function toActor(
  row: Pick<UserRow, "id" | "email" | "name" | "role" | "department" | "manager_id">,
  extra: {
    viewerSub?: string | null;
    stage?: Actor["stage"];
    authMode: AuthMode;
    roles?: Role[];
    realUserId?: string;
    canSwitchDemo?: boolean;
  },
): Actor {
  const roles = extra.roles?.length ? extra.roles : [row.role];
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    roles,
    department: row.department,
    managerId: row.manager_id,
    viewerSub: extra.viewerSub ?? null,
    stage: extra.stage ?? "production",
    authMode: extra.authMode,
    realUserId: extra.realUserId ?? row.id,
    canSwitchDemo: extra.canSwitchDemo === true,
  };
}

export async function actorFromRow(
  row: UserRow,
  extra: {
    viewerSub?: string | null;
    stage?: Actor["stage"];
    authMode: AuthMode;
    realUserId?: string;
    canSwitchDemo?: boolean;
  },
): Promise<Actor> {
  return toActor(row, { ...extra, roles: await loadRoles(row.id, row.role) });
}

export async function setUserRoles(actor: Actor, userId: string, roles: Role[]): Promise<Role[]> {
  if (actor.stage === "preview") {
    throw new AppError("プレビューでは変更できません。公開された画面で操作してください。", 403, "preview_readonly");
  }
  if (!hasRole(actor, "admin")) throw new AppError("ロールを変えられるのは管理者です", 403, "forbidden");
  const unique = ROLE_ORDER.filter((role) => roles.includes(role));
  if (unique.length === 0) throw new AppError("ロールを1つ以上選んでください", 400, "validation");
  if (actor.id === userId && !unique.includes("admin")) {
    throw new AppError("自分の管理者ロールは外せません", 400, "validation");
  }
  const user = await findUserById(userId);
  if (!user) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  const primary = unique.includes(user.role) ? user.role : unique[0];
  await withTransaction(async (tx) => {
    await tx.query("delete from user_roles where user_id = $1", [userId]);
    for (const role of unique) {
      await tx.query("insert into user_roles (user_id, role) values ($1, $2)", [userId, role]);
    }
    await tx.query("update users set role = $1 where id = $2", [primary, userId]);
    await appendAudit(tx, {
      entityType: "user",
      entityId: userId,
      actorUserId: actor.id,
      viewerSub: actor.viewerSub,
      action: "roles",
      payload: { roles: unique },
    });
  });
  return unique;
}

export async function ensureAdminRole(userId: string): Promise<UserRow> {
  await sql(`insert into user_roles (user_id, role) values ($1, 'admin') on conflict do nothing`, [userId]);
  const row = await findUserById(userId);
  if (!row) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  return row;
}

export async function findOrCreateAccount(email: string, name: string): Promise<UserRow> {
  const anyRows = await sql<UserRow>("select * from users where lower(email) = lower($1)", [email.trim()]);
  if (anyRows[0] && !anyRows[0].active) throw new AppError("このアカウントは無効です", 403, "inactive");
  const existingRows = await sql<UserRow>("select * from users where lower(email) = lower($1) and active = true", [email.trim()]);
  const existing = existingRows[0];
  if (existing) return presentUser(existing);
  const id = randomUUID();
  const display = sanitizeDisplayName(name.trim() || email);
  await sql(
    `insert into users (id, email, name, role, department, password_hash) values ($1, $2, $3, 'developer', '', null)`,
    [id, email.trim(), display],
  );
  await sql("insert into user_roles (user_id, role) values ($1, 'developer')", [id]);
  const created = await findUserById(id);
  if (!created) throw new AppError("ユーザーを作成できませんでした", 500, "user");
  return created;
}

export async function findUserById(id: string): Promise<UserRow | null> {
  const rows = await sql<UserRow>("select * from users where id = $1 and active = true", [id]);
  return rows[0] ? presentUser(rows[0]) : null;
}

export async function findUserRecord(id: string): Promise<UserRow | null> {
  const rows = await sql<UserRow>("select * from users where id = $1", [id]);
  return rows[0] ? presentUser(rows[0]) : null;
}

const DEMO_NAME_UPDATES: { email: string; previous: string; name: string }[] = [
  { email: "tanaka@example.com", previous: "田中 美咲", name: "Misaki Tanaka" },
  { email: "suzuki@example.com", previous: "鈴木 翔", name: "Sho Suzuki" },
  { email: "sato@example.com", previous: "佐藤 蓮", name: "Ren Sato" },
  { email: "takahashi@example.com", previous: "高橋 葵", name: "Aoi Takahashi" },
  { email: "yamada@example.com", previous: "山田 一郎", name: "Ichiro Yamada" },
];

export async function renameDemoUsers(): Promise<void> {
  for (const user of DEMO_NAME_UPDATES) {
    await sql(
      `update users set name = $1
       where name = $2 or (lower(email) = lower($3) and name = $2)`,
      [user.name, user.previous, user.email],
    );
  }
}

export async function sanitizeOwnerDisplayNames(): Promise<void> {
  await sql("update users set name = $1 where position($2 in name) > 0", [PORTAL_ADMIN_NAME, OWNER_HANDLE]);
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const rows = await sql<UserRow>("select * from users where lower(email) = lower($1) and active = true", [email.trim()]);
  return rows[0] ? presentUser(rows[0]) : null;
}

export async function listActiveUsers(): Promise<UserRow[]> {
  const rows = await sql<UserRow>("select * from users where active = true order by name");
  return Promise.all(rows.map(presentUser));
}

export async function defaultManagerId(): Promise<string> {
  const rows = await sql<{ id: string }>(
    `select u.id from users u
     where u.active = true
       and (
         exists (select 1 from user_roles r where r.user_id = u.id and r.role = 'manager')
         or (u.role = 'manager' and not exists (select 1 from user_roles r where r.user_id = u.id))
       )
     order by u.name limit 1`,
  );
  if (!rows[0]) throw new AppError("上長が登録されていません", 409, "manager_missing");
  return rows[0].id;
}

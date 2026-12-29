// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { defaultCapabilities, type BuiltinRole } from "../shared/capabilities";
import { appendAudit } from "./audit";
import { loadRolesFile } from "./config";
import { sql, withTransaction } from "./db";
import { AppError } from "./errors";
import { randomBytes } from "node:crypto";
import { devLoginPassword, hashPassword, passwordCost } from "./passwords";
import { ADDRESSED, assertAdministrationRemains, assignRoles, effectiveCapabilities, loadRoles, writeUserRoles } from "./roles";
import type { Actor, AuthMode } from "./types";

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
  role: BuiltinRole;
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
    await withTransaction(async (tx) => {
      if ((await loadRoles(tx, user.id)).length > 0) return;
      await writeUserRoles(tx, { userId: user.id, roles: [user.role], assignedBy: null });
    });
  }
}

export function actorOf(key: DemoUserKey, extra: Partial<Actor> = {}): Actor {
  const user = DEMO_USERS[key];
  const role = extra.role ?? user.role;
  const roles = extra.roles ?? [role];
  return {
    id: extra.id ?? user.id,
    email: extra.email ?? user.email,
    name: extra.name ?? user.name,
    role,
    roles,
    capabilities: extra.capabilities ?? defaultCapabilities(loadRolesFile(), roles),
    department: extra.department ?? user.department,
    managerId: extra.managerId === undefined ? (user.manager ? DEMO_USERS[user.manager].id : null) : extra.managerId,
    viewerSub: extra.viewerSub ?? null,
    stage: extra.stage ?? "production",
    authMode: extra.authMode ?? "dev",
    realUserId: extra.realUserId ?? extra.id ?? user.id,
    canSwitchDemo: extra.canSwitchDemo ?? false,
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
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    roles: await loadRoles({ query: sql }, row.id),
    capabilities: await effectiveCapabilities({ query: sql }, row.id),
    department: row.department,
    managerId: row.manager_id,
    viewerSub: extra.viewerSub ?? null,
    stage: extra.stage ?? "production",
    authMode: extra.authMode,
    realUserId: extra.realUserId ?? row.id,
    canSwitchDemo: extra.canSwitchDemo === true,
  };
}

export async function setUserRoles(actor: Actor, userId: string, roles: string[]): Promise<string[]> {
  if (actor.stage === "preview") {
    throw new AppError("プレビューでは変更できません。公開された画面で操作してください。", 403, "preview_readonly");
  }
  const user = await findUserById(userId);
  if (!user) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  return withTransaction(async (tx) => {
    const saved = await assignRoles(tx, actor, userId, roles);
    await assertAdministrationRemains(tx, actor);
    await appendAudit(tx, {
      entityType: "user",
      entityId: userId,
      actorUserId: actor.id,
      viewerSub: actor.viewerSub,
      action: "roles",
      payload: { roles: saved },
    });
    return saved;
  });
}

export async function ensureAdminRole(userId: string): Promise<UserRow> {
  await withTransaction(async (tx) => {
    const roles = await loadRoles(tx, userId);
    if (!roles.includes("admin")) await writeUserRoles(tx, { userId, roles: [...roles, "admin"], assignedBy: null });
  });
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
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into users (id, email, name, role, department, password_hash) values ($1, $2, $3, 'developer', '', null)`,
      [id, email.trim(), display],
    );
    await writeUserRoles(tx, { userId: id, roles: ["developer"], assignedBy: null });
  });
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

export async function defaultManagerId(requesterId: string): Promise<string> {
  const rows = await sql<{ id: string }>(
    `select u.id from users u
     where u.active = true
       and u.id in (select user_id from (${ADDRESSED}) where capability_id = 'application.approve.manager')
     order by u.id = $1, u.name limit 1`,
    [requesterId],
  );
  if (!rows[0]) throw new AppError("上長が登録されていません", 409, "manager_missing");
  return rows[0].id;
}

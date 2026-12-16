import { sql } from "./db";
import { devLoginPassword, hashPassword } from "./passwords";
import type { Actor, AuthMode, Role } from "./types";

export const DEMO_USERS = {
  tanaka: {
    id: "11111111-1111-4111-8111-111111111111",
    email: "tanaka@example.com",
    name: "田中 美咲",
    role: "developer" as const,
    department: "開発部",
    manager: "suzuki" as const,
  },
  suzuki: {
    id: "22222222-2222-4222-8222-222222222222",
    email: "suzuki@example.com",
    name: "鈴木 翔",
    role: "manager" as const,
    department: "開発部",
    manager: null,
  },
  sato: {
    id: "33333333-3333-4333-8333-333333333333",
    email: "sato@example.com",
    name: "佐藤 蓮",
    role: "ospo" as const,
    department: "オープンソース推進室",
    manager: null,
  },
  takahashi: {
    id: "44444444-4444-4444-8444-444444444444",
    email: "takahashi@example.com",
    name: "高橋 葵",
    role: "legal" as const,
    department: "法務部",
    manager: null,
  },
  yamada: {
    id: "55555555-5555-4555-8555-555555555555",
    email: "yamada@example.com",
    name: "山田 一郎",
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
  const cost = process.env.OSPO_DB === "memory" ? 1024 : 16384;
  demoHash ??= hashPassword(devLoginPassword(), cost);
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
       on conflict (id) do nothing`,
      [user.id, user.email, user.name, user.role, user.department, managerId, hash],
    );
  }
}

export function actorOf(key: DemoUserKey, extra: Partial<Actor> = {}): Actor {
  const user = DEMO_USERS[key];
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    department: user.department,
    managerId: user.manager ? DEMO_USERS[user.manager].id : null,
    viewerSub: null,
    stage: "production",
    authMode: "dev",
    ...extra,
  };
}

export function toActor(
  row: Pick<UserRow, "id" | "email" | "name" | "role" | "department" | "manager_id">,
  extra: { viewerSub?: string | null; stage?: Actor["stage"]; authMode: AuthMode },
): Actor {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    department: row.department,
    managerId: row.manager_id,
    viewerSub: extra.viewerSub ?? null,
    stage: extra.stage ?? "production",
    authMode: extra.authMode,
  };
}

export async function findUserById(id: string): Promise<UserRow | null> {
  const rows = await sql<UserRow>("select * from users where id = $1 and active = true", [id]);
  return rows[0] ?? null;
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const rows = await sql<UserRow>("select * from users where lower(email) = lower($1) and active = true", [email.trim()]);
  return rows[0] ?? null;
}

export async function listActiveUsers(): Promise<UserRow[]> {
  return sql<UserRow>("select * from users where active = true order by name");
}

export async function defaultManagerId(): Promise<string> {
  const rows = await sql<{ id: string }>(
    "select id from users where role = 'manager' and active = true order by name limit 1",
  );
  if (!rows[0]) throw new Error("manager missing");
  return rows[0].id;
}

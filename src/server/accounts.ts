// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { appendAudit } from "./audit";
import { sql, withTransaction } from "./db";
import { AppError } from "./errors";
import { hashPassword, passwordCost, verifyPassword } from "./passwords";
import type { Actor, Role } from "./types";
import { findUserRecord, loadRoles, sanitizeDisplayName } from "./users";
import { hasRole } from "./workflow";

const ROLE_ORDER: Role[] = ["developer", "manager", "ospo", "legal", "admin"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ManagedUser = {
  id: string;
  email: string;
  name: string;
  department: string;
  managerId: string | null;
  managerName: string;
  roles: Role[];
  active: boolean;
  hasPassword: boolean;
};

type UserRecord = {
  id: string;
  email: string;
  name: string;
  role: Role;
  department: string;
  manager_id: string | null;
  password_hash: string | null;
  active: boolean | number;
};

function assertAdmin(actor: Actor): void {
  if (actor.stage === "preview") {
    throw new AppError("プレビューでは変更できません。公開された画面で操作してください。", 403, "preview_readonly");
  }
  if (!hasRole(actor, "admin")) throw new AppError("アカウントを管理できるのは管理者です", 403, "forbidden");
}

function asActive(value: boolean | number): boolean {
  return value === true || value === 1;
}

function cleanRoles(roles: Role[]): Role[] {
  const unique = ROLE_ORDER.filter((role) => roles.includes(role));
  if (unique.length === 0) throw new AppError("ロールを1つ以上選んでください", 400, "validation");
  return unique;
}

function cleanName(name: string): string {
  const display = sanitizeDisplayName(name.trim());
  if (!display || display.length > 120) throw new AppError("名前を入力してください", 400, "validation");
  return display;
}

function cleanEmail(email: string): string {
  const value = email.trim().toLowerCase();
  if (!EMAIL_RE.test(value) || value.length > 200) throw new AppError("メールアドレスを入力してください", 400, "validation");
  return value;
}

function cleanPassword(password: string): string {
  if (password.length < 8 || password.length > 200) throw new AppError("パスワードは8文字以上です", 400, "validation");
  return password;
}

async function assertManager(managerId: string | null, userId?: string): Promise<string | null> {
  if (!managerId) return null;
  if (userId && managerId === userId) throw new AppError("自分を上長にはできません", 400, "validation");
  const manager = await findUserRecord(managerId);
  if (!manager || !asActive(manager.active)) throw new AppError("上長が見つかりません", 400, "validation");
  return manager.id;
}

async function emailTaken(email: string, exceptId?: string): Promise<boolean> {
  const rows = await sql<{ id: string }>("select id from users where lower(email) = lower($1)", [email]);
  return rows.some((row) => row.id !== exceptId);
}

async function present(row: UserRecord): Promise<ManagedUser> {
  const roles = await loadRoles(row.id, row.role);
  let managerName = "";
  if (row.manager_id) {
    const manager = await findUserRecord(row.manager_id);
    managerName = manager ? sanitizeDisplayName(manager.name) : "";
  }
  return {
    id: row.id,
    email: row.email,
    name: sanitizeDisplayName(row.name),
    department: row.department,
    managerId: row.manager_id,
    managerName,
    roles,
    active: asActive(row.active),
    hasPassword: Boolean(row.password_hash),
  };
}

export async function listManagedUsers(actor: Actor): Promise<ManagedUser[]> {
  if (!hasRole(actor, "admin")) throw new AppError("アカウントを管理できるのは管理者です", 403, "forbidden");
  const rows = await sql<UserRecord>("select * from users order by name");
  return Promise.all(rows.map(present));
}

export async function createManagedUser(
  actor: Actor,
  input: { name: string; email: string; department?: string; managerId?: string | null; roles: Role[]; password: string },
): Promise<ManagedUser> {
  assertAdmin(actor);
  const name = cleanName(input.name);
  const email = cleanEmail(input.email);
  const roles = cleanRoles(input.roles);
  const password = cleanPassword(input.password);
  const managerId = await assertManager(input.managerId?.trim() || null);
  if (await emailTaken(email)) throw new AppError("同じメールアドレスは登録済みです", 409, "conflict");
  const id = randomUUID();
  const primary = roles[0];
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into users (id, email, name, role, department, manager_id, password_hash, active)
       values ($1, $2, $3, $4, $5, $6, $7, true)`,
      [id, email, name, primary, (input.department ?? "").trim().slice(0, 120), managerId, hashPassword(password, passwordCost())],
    );
    for (const role of roles) {
      await tx.query("insert into user_roles (user_id, role) values ($1, $2)", [id, role]);
    }
    await appendAudit(tx, {
      entityType: "user",
      entityId: id,
      actorUserId: actor.id,
      viewerSub: actor.viewerSub,
      action: "create",
      payload: { email, roles, department: (input.department ?? "").trim() },
    });
  });
  const created = await findUserRecord(id);
  if (!created) throw new AppError("ユーザーを作成できませんでした", 500, "user");
  return present(created);
}

export async function updateManagedUser(
  actor: Actor,
  userId: string,
  input: {
    name?: string;
    department?: string;
    managerId?: string | null;
    roles?: Role[];
    active?: boolean;
    password?: string;
  },
): Promise<ManagedUser> {
  assertAdmin(actor);
  const current = await findUserRecord(userId);
  if (!current) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  const name = input.name === undefined ? current.name : cleanName(input.name);
  const department = input.department === undefined ? current.department : input.department.trim().slice(0, 120);
  const managerId = input.managerId === undefined ? current.manager_id : await assertManager(input.managerId?.trim() || null, userId);
  const roles = input.roles ? cleanRoles(input.roles) : await loadRoles(current.id, current.role);
  const active = input.active === undefined ? asActive(current.active) : input.active === true;
  if (actor.id === userId && !roles.includes("admin")) {
    throw new AppError("自分の管理者ロールは外せません", 400, "validation");
  }
  if (actor.id === userId && !active) {
    throw new AppError("自分のアカウントは無効にできません", 400, "validation");
  }
  const password = input.password ? cleanPassword(input.password) : null;
  const primary = roles.includes(current.role) ? current.role : roles[0];
  await withTransaction(async (tx) => {
    await tx.query(
      `update users set name = $2, department = $3, manager_id = $4, role = $5, active = $6 where id = $1`,
      [userId, name, department, managerId, primary, active],
    );
    if (input.roles) {
      await tx.query("delete from user_roles where user_id = $1", [userId]);
      for (const role of roles) {
        await tx.query("insert into user_roles (user_id, role) values ($1, $2)", [userId, role]);
      }
    }
    if (password) {
      await tx.query("update users set password_hash = $2 where id = $1", [userId, hashPassword(password, passwordCost())]);
    }
    if (!active) {
      await tx.query("delete from sessions where user_id = $1 or real_user_id = $1", [userId]);
    }
    await appendAudit(tx, {
      entityType: "user",
      entityId: userId,
      actorUserId: actor.id,
      viewerSub: actor.viewerSub,
      action: password ? "password_reset" : active ? "update" : "deactivate",
      payload: { roles, active, department, passwordReset: Boolean(password) },
    });
  });
  const updated = await findUserRecord(userId);
  if (!updated) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  return present(updated);
}

export function passwordChangeAvailable(actor: Actor, passwordHash: string | null): boolean {
  return actor.authMode === "dev" && Boolean(passwordHash);
}

export async function changeOwnPassword(
  actor: Actor,
  input: { currentPassword: string; newPassword: string; confirmPassword: string },
): Promise<void> {
  if (actor.stage === "preview") {
    throw new AppError("プレビューでは変更できません。公開された画面で操作してください。", 403, "preview_readonly");
  }
  const user = await findUserRecord(actor.id);
  if (!user || !asActive(user.active)) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  if (!passwordChangeAvailable(actor, user.password_hash)) {
    throw new AppError("このアカウントはパスワードを使いません", 400, "sso");
  }
  if (input.newPassword !== input.confirmPassword) throw new AppError("新しいパスワードが一致しません", 400, "validation");
  const next = cleanPassword(input.newPassword);
  if (!verifyPassword(input.currentPassword, user.password_hash)) {
    throw new AppError("現在のパスワードが違います", 401, "login");
  }
  await withTransaction(async (tx) => {
    await tx.query("update users set password_hash = $2 where id = $1", [actor.id, hashPassword(next, passwordCost())]);
    await appendAudit(tx, {
      entityType: "user",
      entityId: actor.id,
      actorUserId: actor.id,
      viewerSub: actor.viewerSub,
      action: "password_change",
      payload: { changed: true },
    });
  });
}

export async function ownPasswordState(actor: Actor): Promise<{ available: boolean }> {
  const user = await findUserRecord(actor.id);
  return { available: Boolean(user && passwordChangeAvailable(actor, user.password_hash)) };
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import type { BuiltinRole } from "../shared/capabilities";
import { appendAudit } from "./audit";
import { can, requireCapability, requireDirectChange } from "./authorize";
import { sql, withTransaction } from "./db";
import { AppError } from "./errors";
import { hashPassword, passwordCost, verifyPassword } from "./passwords";
import { assertAdministrationRemains, assertWithinActor, assignRoles, loadRoles } from "./roles";
import type { Actor } from "./types";
import { findUserRecord, sanitizeDisplayName } from "./users";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ManagedUser = {
  id: string;
  email: string;
  name: string;
  department: string;
  managerId: string | null;
  managerName: string;
  roles: string[];
  active: boolean;
  hasPassword: boolean;
  linked: boolean;
};

type UserRecord = {
  id: string;
  email: string;
  name: string;
  role: BuiltinRole;
  department: string;
  manager_id: string | null;
  password_hash: string | null;
  active: boolean | number;
};

function assertCanManage(actor: Actor): void {
  requireDirectChange(actor);
  requireCapability(actor, "users.manage", "アカウントを管理する権限がありません");
}

function asActive(value: boolean | number): boolean {
  return value === true || value === 1;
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

function sameRoles(left: string[], right: string[]): boolean {
  return new Set(left).size === right.length && right.every((role) => left.includes(role));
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
  const roles = await loadRoles({ query: sql }, row.id);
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
    linked: (await sql("select 1 from user_identities where user_id = $1 limit 1", [row.id])).length > 0,
  };
}

export async function listManagedUsers(actor: Actor): Promise<ManagedUser[]> {
  if (!can(actor, "users.roles.assign")) requireCapability(actor, "users.manage", "アカウントを管理する権限がありません");
  const rows = await sql<UserRecord>("select * from users order by name");
  return Promise.all(rows.map(present));
}

export async function createManagedUser(
  actor: Actor,
  input: { name: string; email: string; department?: string; managerId?: string | null; roles: string[]; password: string },
): Promise<ManagedUser> {
  assertCanManage(actor);
  const name = cleanName(input.name);
  const email = cleanEmail(input.email);
  const password = cleanPassword(input.password);
  const managerId = await assertManager(input.managerId?.trim() || null);
  if (await emailTaken(email)) throw new AppError("同じメールアドレスは登録済みです", 409, "conflict");
  const id = randomUUID();
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into users (id, email, name, role, department, manager_id, password_hash, active)
       values ($1, $2, $3, 'developer', $4, $5, $6, true)`,
      [id, email, name, (input.department ?? "").trim().slice(0, 120), managerId, hashPassword(password, passwordCost())],
    );
    const roles = await assignRoles(tx, actor, id, input.roles);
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
    roles?: string[];
    active?: boolean;
    password?: string;
    unlinkSignIn?: boolean;
  },
): Promise<ManagedUser> {
  assertCanManage(actor);
  const current = await findUserRecord(userId);
  if (!current) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  const name = input.name === undefined ? current.name : cleanName(input.name);
  const department = input.department === undefined ? current.department : input.department.trim().slice(0, 120);
  const managerId = input.managerId === undefined ? current.manager_id : await assertManager(input.managerId?.trim() || null, userId);
  const active = input.active === undefined ? asActive(current.active) : input.active === true;
  if (actor.id === userId && !active) {
    throw new AppError("自分のアカウントは無効にできません", 400, "validation");
  }
  const password = input.password ? cleanPassword(input.password) : null;
  await withTransaction(async (tx) => {
    await assertWithinActor(tx, actor, userId);
    await tx.query(
      `update users set name = $2, department = $3, manager_id = $4, active = $5 where id = $1`,
      [userId, name, department, managerId, active],
    );
    let roles = await loadRoles(tx, userId);
    const rolesChange = input.roles && !sameRoles(input.roles, roles) ? input.roles : null;
    if (rolesChange) roles = await assignRoles(tx, actor, userId, rolesChange);
    if (rolesChange || !active) await assertAdministrationRemains(tx, actor);
    if (password) {
      await tx.query("update users set password_hash = $2 where id = $1", [userId, hashPassword(password, passwordCost())]);
    }
    if (input.unlinkSignIn) await tx.query("delete from user_identities where user_id = $1", [userId]);
    if (!active || input.unlinkSignIn) {
      await tx.query("delete from sessions where user_id = $1 or real_user_id = $1", [userId]);
    }
    await appendAudit(tx, {
      entityType: "user",
      entityId: userId,
      actorUserId: actor.id,
      viewerSub: actor.viewerSub,
      action: password ? "password_reset" : active ? "update" : "deactivate",
      payload: { roles, active, department, passwordReset: Boolean(password), signInUnlinked: input.unlinkSignIn === true },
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
  requireDirectChange(actor);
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

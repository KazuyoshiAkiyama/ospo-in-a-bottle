// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { isCapability, permissionOrigins, type Capability, type Grant, type HeldPermission, type RoleContent } from "../shared/capabilities";
import { appendAudit } from "./audit";
import { can, requireCapability, requireDirectChange } from "./authorize";
import { loadRolesFile } from "./config";
import { sql, withTransaction, type Queryable } from "./db";
import { AppError } from "./errors";
import { assertAdministrationRemains, assertMayGive, assertWithinActor, listRoleOptions, loadRoles } from "./roles";
import { tokyoToday } from "./training";
import type { Actor } from "./types";
import { findUserRecord } from "./users";

function requireRoleEditor(actor: Actor): void {
  requireDirectChange(actor);
  requireCapability(actor, "roles.manage", "ロールの内容を編集する権限がありません");
}

function parseLabel(raw: unknown): string {
  const value = typeof raw === "string" ? raw.trim() : "";
  // The database layer reads text that starts like this as JSON.
  if (!value || value.length > 60 || /^[[{]/.test(value)) {
    throw new AppError("ロールの名前を日本語と英語で入力してください（60文字まで）", 400, "validation");
  }
  return value;
}

export function parseRole(raw: unknown): RoleContent {
  const value = (raw ?? {}) as { label?: { ja?: unknown; en?: unknown } | null; capabilities?: unknown };
  const label = { ja: parseLabel(value.label?.ja), en: parseLabel(value.label?.en) };
  if (!Array.isArray(value.capabilities) || !value.capabilities.every(isCapability)) {
    throw new AppError("権限が不正です", 400, "validation");
  }
  return { label, capabilities: [...new Set(value.capabilities)] };
}

export function parseGrants(raw: unknown): Grant[] {
  const items = (raw as { grants?: unknown } | null)?.grants;
  if (!Array.isArray(items)) throw new AppError("権限が不正です", 400, "validation");
  const grants = items.map((item: { capability?: unknown; expiresOn?: unknown } | null): Grant => {
    if (!isCapability(item?.capability)) throw new AppError("権限が不正です", 400, "validation");
    const expiresOn = item.expiresOn ?? null;
    if (expiresOn !== null && (typeof expiresOn !== "string" || !isDay(expiresOn))) {
      throw new AppError("期限の日付が不正です", 400, "validation");
    }
    return { capability: item.capability, expiresOn };
  });
  if (new Set(grants.map((item) => item.capability)).size !== grants.length) {
    throw new AppError("同じ権限が2回あります", 400, "validation");
  }
  return grants;
}

function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function endOfDay(day: string): string {
  return new Date(`${day}T23:59:59.999+09:00`).toISOString();
}

async function findRole(tx: Queryable, id: string) {
  const role = (await listRoleOptions(tx)).find((item) => item.id === id);
  if (!role) throw new AppError("ロールが見つかりません", 404, "not_found");
  return role;
}

/** Writes one role inside the limits of the actor, and records the difference. A null `after` deletes the role. */
async function changeRole(
  tx: Queryable,
  actor: Actor,
  change: { id: string; action: string; before: RoleContent | null; after: RoleContent | null; customized: boolean },
): Promise<void> {
  const { id, action, before, after, customized } = change;
  const held = before?.capabilities ?? [];
  const wanted = after?.capabilities ?? [];
  const added = wanted.filter((item) => !held.includes(item));
  const removed = held.filter((item) => !wanted.includes(item));
  if (held.some((item) => !can(actor, item))) {
    throw new AppError("自分が持たない権限を含むロールは変更できません", 403, "forbidden");
  }
  await assertMayGive(tx, actor, added.map((capability) => ({ capability, expiresAt: null })));
  if (after) {
    await tx.query(
      `insert into roles (id, label_ja, label_en, customized) values ($1, $2, $3, $4)
       on conflict (id) do update set label_ja = excluded.label_ja, label_en = excluded.label_en, customized = excluded.customized`,
      [id, after.label.ja, after.label.en, customized ? 1 : 0],
    );
    await tx.query("delete from role_capabilities where role_id = $1 and capability_id in (select value from json_each($2))", [id, removed]);
    for (const capability of added) {
      await tx.query("insert into role_capabilities (role_id, capability_id) values ($1, $2)", [id, capability]);
    }
  } else {
    await tx.query("delete from roles where id = $1", [id]);
  }
  await assertAdministrationRemains(tx, actor);
  await appendAudit(tx, {
    entityType: "role",
    entityId: id,
    actorUserId: actor.id,
    viewerSub: actor.viewerSub,
    action,
    payload: { before: before?.label ?? null, after: after?.label ?? null, added, removed },
  });
}

export async function createRole(actor: Actor, role: RoleContent): Promise<string> {
  requireRoleEditor(actor);
  const id = randomUUID();
  await withTransaction((tx) => changeRole(tx, actor, { id, action: "create", before: null, after: role, customized: true }));
  return id;
}

export async function updateRole(actor: Actor, id: string, role: RoleContent): Promise<void> {
  requireRoleEditor(actor);
  await withTransaction(async (tx) => {
    const before = await findRole(tx, id);
    // Saving without a change must not cut the role off from config/roles.yaml.
    if (JSON.stringify([before.label, [...before.capabilities].sort()]) === JSON.stringify([role.label, [...role.capabilities].sort()])) return;
    await changeRole(tx, actor, { id, action: "update", before, after: role, customized: true });
  });
}

export async function resetRole(actor: Actor, id: string): Promise<void> {
  requireRoleEditor(actor);
  await withTransaction(async (tx) => {
    const before = await findRole(tx, id);
    if (!before.defaults) throw new AppError("このロールには初期の内容がありません", 400, "validation");
    await changeRole(tx, actor, { id, action: "reset", before, after: before.defaults, customized: false });
  });
}

export async function deleteRole(actor: Actor, id: string): Promise<void> {
  requireRoleEditor(actor);
  await withTransaction(async (tx) => {
    const before = await findRole(tx, id);
    if (before.defaults) throw new AppError("標準のロールは削除できません", 400, "validation");
    const users = await tx.query("select 1 from user_role_assignments where role_id = $1 limit 1", [id]);
    if (users[0]) throw new AppError("利用者が持っているロールは削除できません", 409, "conflict");
    await changeRole(tx, actor, { id, action: "delete", before, after: null, customized: true });
  });
}

async function loadGrants(db: Queryable, userId: string): Promise<{ capability: Capability; expiresAt: string | null }[]> {
  const rows = await db.query<{ capability_id: string; expires_at: string | null }>(
    `select capability_id, expires_at from user_capabilities
     where user_id = $1 and (expires_at is null or expires_at > now()) order by capability_id`,
    [userId],
  );
  return rows.flatMap((row) => (isCapability(row.capability_id) ? [{ capability: row.capability_id, expiresAt: row.expires_at }] : []));
}

function presentGrant(grant: { capability: Capability; expiresAt: string | null }): Grant {
  return { capability: grant.capability, expiresOn: grant.expiresAt && tokyoToday(new Date(grant.expiresAt)) };
}

export async function setUserGrants(actor: Actor, userId: string, grants: Grant[]): Promise<void> {
  requireDirectChange(actor);
  requireCapability(actor, "users.roles.assign", "個別の権限を付与する権限がありません");
  if (!(await findUserRecord(userId))) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  await withTransaction(async (tx) => {
    await assertWithinActor(tx, actor, userId);
    const current = (await loadGrants(tx, userId)).map(presentGrant);
    const missingFrom = (list: Grant[]) => (item: Grant) =>
      !list.some((other) => other.capability === item.capability && other.expiresOn === item.expiresOn);
    const added = grants.filter(missingFrom(current));
    const removed = current.filter(missingFrom(grants));
    const given = added.map((item) => ({ capability: item.capability, expiresAt: item.expiresOn && endOfDay(item.expiresOn) }));
    if (given.some((item) => item.expiresAt && item.expiresAt <= new Date().toISOString())) {
      throw new AppError("期限には今日以降の日付を選んでください", 400, "validation");
    }
    await assertMayGive(tx, actor, given);
    for (const { capability } of removed) {
      await tx.query("delete from user_capabilities where user_id = $1 and capability_id = $2", [userId, capability]);
    }
    for (const { capability, expiresAt } of given) {
      await tx.query(
        `insert into user_capabilities (user_id, capability_id, granted_by, expires_at) values ($1, $2, $3, $4)
         on conflict (user_id, capability_id) do update
         set granted_by = excluded.granted_by, expires_at = excluded.expires_at, created_at = now()`,
        [userId, capability, actor.id, expiresAt],
      );
    }
    await assertAdministrationRemains(tx, actor);
    await appendAudit(tx, {
      entityType: "user",
      entityId: userId,
      actorUserId: actor.id,
      viewerSub: actor.viewerSub,
      action: "capabilities",
      payload: { added, removed },
    });
  });
}

export type UserPermissions = { grants: Grant[]; permissions: HeldPermission[] };

export async function userPermissions(actor: Actor, userId: string): Promise<UserPermissions> {
  if (userId !== actor.id && !can(actor, "users.roles.assign")) {
    requireCapability(actor, "users.manage", "この利用者の権限を見る権限がありません");
  }
  const user = await findUserRecord(userId);
  if (!user) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  const db = { query: sql };
  const grants = (await loadGrants(db, userId)).map(presentGrant);
  if (!user.active) return { grants, permissions: [] };
  const assigned = await loadRoles(db, userId);
  const roles = (await listRoleOptions(db)).filter((role) => assigned.includes(role.id));
  return { grants, permissions: permissionOrigins(loadRolesFile().baseline, roles, grants) };
}

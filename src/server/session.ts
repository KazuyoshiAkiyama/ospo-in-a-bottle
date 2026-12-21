// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { createHash, randomBytes } from "node:crypto";
import { asIso, sql } from "./db";
import { AppError } from "./errors";
import { loadAuthFile } from "./config";
import { verifyPassword } from "./passwords";
import type { Actor, AuthMode } from "./types";
import {
  findUserByEmail,
  findUserById,
  actorFromRow,
  ensureAdminRole,
  findOrCreateAccount,
  loadRoles,
  DEMO_USERS,
  insertDemoUsers,
} from "./users";
import { getSettings } from "./settings";
import { hasRole } from "./workflow";

const DEMO_USER_IDS = new Set(Object.values(DEMO_USERS).map((user) => user.id));

export function authModeFrom(input: { cursorAppId?: string; provider: "dev" | "oidc" }): AuthMode {
  if ((input.cursorAppId ?? "").trim() !== "") return "cursor";
  if (input.provider === "oidc") return "oidc";
  return "dev";
}

export function resolveAuthMode(): AuthMode {
  return authModeFrom({ cursorAppId: process.env.CURSOR_APP_ID, provider: loadAuthFile().provider });
}

export function cookieSecureFromEnv(env: Record<string, string | undefined> = process.env): boolean {
  const base = (env.APP_BASE_URL ?? "").trim().toLowerCase();
  if (base.startsWith("https://")) return true;
  return env.COOKIE_SECURE === "true";
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function sessionCookie(id: string): { name: string; value: string; options: { httpOnly: true; sameSite: "lax"; path: string; secure: boolean; maxAge: number } } {
  return {
    name: "ospo_session",
    value: id,
    options: {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: cookieSecureFromEnv(),
      maxAge: 60 * 60 * 24 * 14,
    },
  };
}

function splitAllowlist(value: string | undefined): string[] {
  return (value ?? "")
    .split(/[, \n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function isAllowlistedAdmin(email: string | undefined, sub: string | undefined): boolean {
  const entries = splitAllowlist(process.env.OSPO_ADMIN_EMAILS);
  const emails = new Set(entries.filter((item) => item.includes("@")).map((item) => item.toLowerCase()));
  const subs = new Set([...splitAllowlist(process.env.OSPO_ADMIN_SUBS), ...entries.filter((item) => !item.includes("@"))]);
  const normalizedEmail = (email ?? "").trim().toLowerCase();
  const normalizedSub = (sub ?? "").trim();
  return (normalizedEmail !== "" && emails.has(normalizedEmail)) || (normalizedSub !== "" && subs.has(normalizedSub));
}

async function userIsAdmin(userId: string): Promise<boolean> {
  const user = await findUserById(userId);
  if (!user) return false;
  const roles = await loadRoles(user.id, user.role);
  return roles.includes("admin");
}

async function grantAllowlistedAdmin<T extends { id: string; email: string }>(user: T, sub?: string): Promise<T> {
  if (await userIsAdmin(user.id)) return user;
  if (!isAllowlistedAdmin(user.email, sub)) return user;
  const updated = await ensureAdminRole(user.id);
  return { ...user, ...updated };
}

export async function createSession(userId: string): Promise<string> {
  const id = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  await sql("insert into sessions (id, user_id, real_user_id, expires_at) values ($1, $2, $2, $3)", [id, userId, expires]);
  return id;
}

export async function deleteSession(sessionId: string): Promise<void> {
  await sql("delete from sessions where id = $1", [sessionId]);
}

export async function actorFromSession(sessionId: string): Promise<Actor | null> {
  const rows = await sql<{ user_id: string; real_user_id: string | null; expires_at: unknown }>(
    "select user_id, real_user_id, expires_at from sessions where id = $1",
    [sessionId],
  );
  const row = rows[0];
  if (!row) return null;
  if (new Date(asIso(row.expires_at)).getTime() < Date.now()) {
    await sql("delete from sessions where id = $1", [sessionId]);
    return null;
  }
  const realId = row.real_user_id || row.user_id;
  const real = await findUserById(realId);
  if (!real) return null;
  const settings = await getSettings();
  const canSwitch = settings.demoMode && (await userIsAdmin(real.id));
  let actingId = row.user_id;
  if (actingId !== real.id && (!canSwitch || !DEMO_USER_IDS.has(actingId))) {
    actingId = real.id;
    await sql("update sessions set user_id = $2 where id = $1", [sessionId, real.id]);
  }
  const acting = actingId === real.id ? real : await findUserById(actingId);
  if (!acting) return null;
  const mode = resolveAuthMode();
  return actorFromRow(acting, {
    authMode: mode === "cursor" ? "dev" : mode,
    realUserId: real.id,
    canSwitchDemo: canSwitch,
  });
}

export async function loginWithPassword(email: string, password: string): Promise<Actor> {
  if (resolveAuthMode() !== "dev") throw new AppError("パスワードログインは無効です", 404, "not_found");
  const user = await findUserByEmail(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw new AppError("メールアドレスまたはパスワードが違います", 401, "login");
  }
  return actorFromRow(user, { authMode: "dev" });
}

export async function loginDemo(userId: string): Promise<Actor> {
  if (resolveAuthMode() !== "dev") throw new AppError("デモログインは無効です", 404, "not_found");
  const user = await findUserById(userId);
  if (!user) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  return actorFromRow(user, { authMode: "dev" });
}

export async function actorForViewer(viewer: {
  sub: string;
  stage: "production" | "preview";
  email?: string;
  name?: string;
}): Promise<Actor> {
  const settings = await getSettings();
  const created = await accountForViewer(viewer);
  const account = await grantAllowlistedAdmin(created, viewer.sub);
  const real = await actorFromRow(account, { authMode: "cursor", viewerSub: viewer.sub, stage: viewer.stage, realUserId: account.id });
  const canSwitch = settings.demoMode && hasRole(real, "admin");
  if (settings.demoMode) await insertDemoUsers();
  const key = viewerKey(viewer.sub, viewer.stage);
  await sql(
    `insert into viewer_actors (viewer_sub, user_id) values ($1, $2)
     on conflict (viewer_sub) do update set user_id = excluded.user_id, updated_at = now()`,
    [key, account.id],
  );
  if (!canSwitch) {
    await sql("update viewer_actors set acting_user_id = null where viewer_sub = $1", [key]);
    return { ...real, canSwitchDemo: false };
  }
  const linked = await sql<{ acting_user_id: string | null }>("select acting_user_id from viewer_actors where viewer_sub = $1", [key]);
  const actingId = linked[0]?.acting_user_id;
  if (actingId && DEMO_USER_IDS.has(actingId)) {
    const acting = await findUserById(actingId);
    if (acting) {
      return actorFromRow(acting, {
        authMode: "cursor",
        viewerSub: viewer.sub,
        stage: viewer.stage,
        realUserId: account.id,
        canSwitchDemo: true,
      });
    }
  }
  return { ...real, canSwitchDemo: true };
}

export async function actAs(actor: Actor, userId: string, sessionId: string | null): Promise<void> {
  const settings = await getSettings();
  if (!settings.demoMode || actor.authMode === "oidc") {
    throw new AppError("この環境ではロールを切り替えられません", 403, "forbidden");
  }
  const real = await realAccountForSwitch(actor, sessionId);
  if (!(await userIsAdmin(real.id))) {
    throw new AppError("ロールを切り替えられるのは管理者です", 403, "forbidden");
  }
  if (userId !== real.id && !DEMO_USER_IDS.has(userId)) {
    throw new AppError("切り替え先が不正です", 403, "forbidden");
  }
  const user = await findUserById(userId);
  if (!user) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  if (actor.authMode === "cursor") {
    if (!actor.viewerSub) throw new AppError("閲覧者を確認できません", 401, "unauthorized");
    const key = viewerKey(actor.viewerSub, actor.stage);
    await sql(
      `insert into viewer_actors (viewer_sub, user_id, acting_user_id) values ($1, $2, $3)
       on conflict (viewer_sub) do update set user_id = excluded.user_id, acting_user_id = excluded.acting_user_id, updated_at = now()`,
      [key, real.id, userId === real.id ? null : userId],
    );
    return;
  }
  if (!sessionId) throw new AppError("ログインが必要です", 401, "unauthorized");
  await sql("update sessions set user_id = $1, real_user_id = $2 where id = $3", [userId, real.id, sessionId]);
}

async function realAccountForSwitch(actor: Actor, sessionId: string | null) {
  if (actor.authMode === "cursor") {
    if (!actor.viewerSub) throw new AppError("閲覧者を確認できません", 401, "unauthorized");
    const key = viewerKey(actor.viewerSub, actor.stage);
    const linked = await sql<{ user_id: string }>("select user_id from viewer_actors where viewer_sub = $1", [key]);
    const real = linked[0] ? await findUserById(linked[0].user_id) : null;
    if (!real) throw new AppError("ユーザーが見つかりません", 404, "not_found");
    return real;
  }
  if (!sessionId) throw new AppError("ログインが必要です", 401, "unauthorized");
  const rows = await sql<{ user_id: string; real_user_id: string | null }>(
    "select user_id, real_user_id from sessions where id = $1",
    [sessionId],
  );
  const row = rows[0];
  if (!row) throw new AppError("ログインが必要です", 401, "unauthorized");
  const real = await findUserById(row.real_user_id || row.user_id);
  if (!real) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  return real;
}

function viewerKey(sub: string, stage: "production" | "preview"): string {
  return stage === "preview" ? `preview:${sub}` : sub;
}

async function accountForViewer(viewer: { sub: string; stage: "production" | "preview"; email?: string; name?: string }) {
  const email = viewer.email?.trim() ?? "";
  if (email) return findOrCreateAccount(email, viewer.name ?? "");
  const key = viewerKey(viewer.sub, viewer.stage);
  const linked = await sql<{ user_id: string }>("select user_id from viewer_actors where viewer_sub = $1", [key]);
  if (linked[0]) {
    const user = await findUserById(linked[0].user_id);
    if (user && !DEMO_USER_IDS.has(user.id)) return user;
  }
  const digest = createHash("sha256").update(key).digest("hex").slice(0, 24);
  const created = await findOrCreateAccount(`viewer-${digest}@users.invalid`, viewer.name?.trim() || "Viewer");
  await sql(
    "insert into viewer_actors (viewer_sub, user_id) values ($1, $2) on conflict (viewer_sub) do nothing",
    [key, created.id],
  );
  return created;
}

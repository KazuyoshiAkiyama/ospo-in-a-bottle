// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomBytes } from "node:crypto";
import { asIso, sql } from "./db";
import { AppError } from "./errors";
import { loadAuthFile } from "./config";
import { verifyPassword } from "./passwords";
import type { Actor, AuthMode } from "./types";
import {
  findUserByEmail,
  findUserById,
  actorFromRow,
  DEMO_USERS,
} from "./users";
import { can } from "./authorize";
import { effectiveCapabilities } from "./roles";
import { getSettings } from "./settings";

const DEMO_USER_IDS = new Set(Object.values(DEMO_USERS).map((user) => user.id));

export function resolveAuthMode(): AuthMode {
  return loadAuthFile().provider;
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

async function mayImpersonate(userId: string): Promise<boolean> {
  return can({ capabilities: await effectiveCapabilities({ query: sql }, userId) }, "demo.impersonate");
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
  const mode = resolveAuthMode();
  const canSwitch = settings.demoMode && mode !== "oidc" && (await mayImpersonate(real.id));
  let actingId = row.user_id;
  if (actingId !== real.id && (!canSwitch || !DEMO_USER_IDS.has(actingId))) {
    actingId = real.id;
    await sql("update sessions set user_id = $2 where id = $1", [sessionId, real.id]);
  }
  const acting = actingId === real.id ? real : await findUserById(actingId);
  if (!acting) return null;
  return actorFromRow(acting, {
    authMode: mode,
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
  if (resolveAuthMode() !== "dev" || !(await getSettings()).demoMode) throw new AppError("デモログインは無効です", 404, "not_found");
  const user = await findUserById(userId);
  if (!user) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  return actorFromRow(user, { authMode: "dev" });
}

export async function actAs(actor: Actor, userId: string, sessionId: string | null): Promise<void> {
  const settings = await getSettings();
  if (!settings.demoMode || actor.authMode === "oidc") {
    throw new AppError("この環境ではロールを切り替えられません", 403, "forbidden");
  }
  const real = await realAccountForSwitch(sessionId);
  if (!(await mayImpersonate(real.id))) {
    throw new AppError("利用者を切り替える権限がありません", 403, "forbidden");
  }
  if (userId !== real.id && !DEMO_USER_IDS.has(userId)) {
    throw new AppError("切り替え先が不正です", 403, "forbidden");
  }
  const user = await findUserById(userId);
  if (!user) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  if (!sessionId) throw new AppError("ログインが必要です", 401, "unauthorized");
  await sql("update sessions set user_id = $1, real_user_id = $2 where id = $3", [userId, real.id, sessionId]);
}

async function realAccountForSwitch(sessionId: string | null) {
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

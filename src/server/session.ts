import { createHash, randomBytes } from "node:crypto";
import { asIso, sql } from "./db";
import { AppError } from "./errors";
import { loadAuthFile } from "./config";
import { verifyPassword } from "./passwords";
import type { Actor, AuthMode } from "./types";
import { findUserByEmail, findUserById, actorFromRow, ensureAdminRole, findOrCreateAccount, DEMO_USERS, insertDemoUsers } from "./users";
import { getSettings } from "./settings";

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

export async function createSession(userId: string): Promise<string> {
  const id = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  await sql("insert into sessions (id, user_id, expires_at) values ($1, $2, $3)", [id, userId, expires]);
  return id;
}

export async function deleteSession(sessionId: string): Promise<void> {
  await sql("delete from sessions where id = $1", [sessionId]);
}

export async function actorFromSession(sessionId: string): Promise<Actor | null> {
  const rows = await sql<{ user_id: string; expires_at: unknown }>("select user_id, expires_at from sessions where id = $1", [sessionId]);
  const row = rows[0];
  if (!row) return null;
  if (new Date(asIso(row.expires_at)).getTime() < Date.now()) {
    await sql("delete from sessions where id = $1", [sessionId]);
    return null;
  }
  const user = await findUserById(row.user_id);
  if (!user) return null;
  const mode = resolveAuthMode();
  return actorFromRow(user, { authMode: mode === "cursor" ? "dev" : mode });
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
  if (!settings.demoMode) {
    const created = await accountForViewer(viewer);
    const account = (await viewerOwnsApp(viewer.sub, viewer.stage)) ? await ensureAdminRole(created.id) : created;
    return actorFromRow(account, { authMode: "cursor", viewerSub: viewer.sub, stage: viewer.stage });
  }
  await insertDemoUsers();
  const key = viewerKey(viewer.sub, viewer.stage);
  const existing = await sql<{ user_id: string }>("select user_id from viewer_actors where viewer_sub = $1", [key]);
  let userId = existing[0]?.user_id;
  if (!userId) {
    userId = DEMO_USERS.tanaka.id;
    await sql(
      "insert into viewer_actors (viewer_sub, user_id) values ($1, $2) on conflict (viewer_sub) do nothing",
      [key, userId],
    );
  }
  const user = await findUserById(userId);
  if (!user) throw new AppError("ユーザーが見つかりません", 500, "user");
  return actorFromRow(user, { authMode: "cursor", viewerSub: viewer.sub, stage: viewer.stage });
}

export async function actAs(actor: Actor, userId: string, sessionId: string | null): Promise<void> {
  const settings = await getSettings();
  if (!settings.demoMode || actor.authMode === "oidc") {
    throw new AppError("この環境ではロールを切り替えられません", 403, "forbidden");
  }
  const user = await findUserById(userId);
  if (!user) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  if (actor.authMode === "cursor") {
    if (!actor.viewerSub) throw new AppError("閲覧者を確認できません", 401, "unauthorized");
    const key = viewerKey(actor.viewerSub, actor.stage);
    await sql(
      `insert into viewer_actors (viewer_sub, user_id) values ($1, $2)
       on conflict (viewer_sub) do update set user_id = excluded.user_id, updated_at = now()`,
      [key, userId],
    );
    return;
  }
  if (!sessionId) throw new AppError("ログインが必要です", 401, "unauthorized");
  await sql("update sessions set user_id = $1 where id = $2", [userId, sessionId]);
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
    if (user) return user;
  }
  const digest = createHash("sha256").update(key).digest("hex").slice(0, 24);
  const created = await findOrCreateAccount(`viewer-${digest}@users.invalid`, viewer.name?.trim() || "Viewer");
  await sql(
    "insert into viewer_actors (viewer_sub, user_id) values ($1, $2) on conflict (viewer_sub) do nothing",
    [key, created.id],
  );
  return created;
}

async function viewerOwnsApp(sub: string, stage: "production" | "preview"): Promise<boolean> {
  const viewerSub = sub.trim();
  if (!viewerSub) return false;
  const existing = await sql<{ viewer_sub: string }>("select viewer_sub from app_owner where id = 1");
  if (existing[0]) return existing[0].viewer_sub === viewerSub;
  if (stage !== "production") return false;
  await sql("insert into app_owner (id, viewer_sub) values (1, $1) on conflict (id) do nothing", [viewerSub]);
  const claimed = await sql<{ viewer_sub: string }>("select viewer_sub from app_owner where id = 1");
  return claimed[0]?.viewer_sub === viewerSub;
}

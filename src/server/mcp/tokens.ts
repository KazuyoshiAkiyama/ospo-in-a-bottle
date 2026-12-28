// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { appendAudit } from "../audit";
import { assertWritable } from "../applications";
import { asIso, sql, withTransaction } from "../db";
import { AppError } from "../errors";
import { actorFromRow, findUserById } from "../users";
import { resolveAuthMode } from "../session";
import type { Actor } from "../types";

export type McpScope = "read" | "write";

export const TOKEN_PREFIX = "ospo_mcp_";
export const DEFAULT_EXPIRY_DAYS = 90;
export const MAX_EXPIRY_DAYS = 365;
export const MAX_ACTIVE_TOKENS = 10;

export type McpTokenView = {
  id: string;
  name: string;
  hint: string;
  scope: McpScope;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  expired: boolean;
};

type TokenRow = {
  id: string;
  user_id: string;
  name: string;
  token_hash: string;
  token_hint: string;
  scope: string;
  expires_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function view(row: TokenRow, now = Date.now()): McpTokenView {
  return {
    id: row.id,
    name: row.name,
    hint: row.token_hint,
    scope: row.scope === "write" ? "write" : "read",
    expiresAt: asIso(row.expires_at),
    lastUsedAt: row.last_used_at ? asIso(row.last_used_at) : null,
    revokedAt: row.revoked_at ? asIso(row.revoked_at) : null,
    createdAt: asIso(row.created_at),
    expired: new Date(asIso(row.expires_at)).getTime() <= now,
  };
}

export async function listOwnTokens(actor: Actor): Promise<McpTokenView[]> {
  const rows = await sql<TokenRow>(
    "select * from mcp_tokens where user_id = $1 order by (revoked_at is not null), created_at desc",
    [actor.id],
  );
  return rows.map((row) => view(row));
}

export async function createOwnToken(
  actor: Actor,
  input: { name?: unknown; scope?: unknown; expiresInDays?: unknown },
): Promise<{ token: string; record: McpTokenView }> {
  assertWritable(actor);
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 60) throw new AppError("トークンの名前を入力してください（60文字まで）", 400, "validation");
  const scope: McpScope = input.scope === "write" ? "write" : input.scope === "read" || input.scope === undefined ? "read" : (() => {
    throw new AppError("権限の範囲が不正です", 400, "validation");
  })();
  const days = input.expiresInDays === undefined || input.expiresInDays === null || input.expiresInDays === ""
    ? DEFAULT_EXPIRY_DAYS
    : Number(input.expiresInDays);
  if (!Number.isInteger(days) || days < 1 || days > MAX_EXPIRY_DAYS) {
    throw new AppError("有効期間は1日から365日までです", 400, "validation");
  }
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  const id = randomUUID();
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  const hint = `${TOKEN_PREFIX}${token.slice(TOKEN_PREFIX.length, TOKEN_PREFIX.length + 4)}…`;
  await withTransaction(async (tx) => {
    const active = await tx.query<{ n: number }>(
      "select count(*) as n from mcp_tokens where user_id = $1 and revoked_at is null and expires_at > $2",
      [actor.id, new Date().toISOString()],
    );
    if (Number(active[0]?.n ?? 0) >= MAX_ACTIVE_TOKENS) {
      throw new AppError("有効なトークンは1人あたり10個までです。使わないトークンを取り消してください", 409, "limit");
    }
    await tx.query(
      `insert into mcp_tokens (id, user_id, name, token_hash, token_hint, scope, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [id, actor.id, name, hashToken(token), hint, scope, expiresAt],
    );
    await appendAudit(tx, {
      entityType: "mcp_token",
      entityId: id,
      actorUserId: actor.id,
      viewerSub: actor.viewerSub,
      action: "mcp_token_create",
      payload: { name, scope, expiresAt, hint },
    });
  });
  const rows = await sql<TokenRow>("select * from mcp_tokens where id = $1", [id]);
  return { token, record: view(rows[0]) };
}

export async function revokeOwnToken(actor: Actor, id: string): Promise<McpTokenView> {
  assertWritable(actor);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new AppError("トークンが見つかりません", 404, "not_found");
  await withTransaction(async (tx) => {
    const rows = await tx.query<TokenRow>("select * from mcp_tokens where id = $1 and user_id = $2", [id, actor.id]);
    const row = rows[0];
    if (!row) throw new AppError("トークンが見つかりません", 404, "not_found");
    if (row.revoked_at) return;
    await tx.query("update mcp_tokens set revoked_at = $2 where id = $1", [id, new Date().toISOString()]);
    await appendAudit(tx, {
      entityType: "mcp_token",
      entityId: id,
      actorUserId: actor.id,
      viewerSub: actor.viewerSub,
      action: "mcp_token_revoke",
      payload: { name: row.name, hint: row.token_hint },
    });
  });
  const rows = await sql<TokenRow>("select * from mcp_tokens where id = $1", [id]);
  return view(rows[0]);
}

export type McpPrincipal = {
  actor: Actor;
  tokenId: string;
  scope: McpScope;
};

export type TokenFailure = "missing" | "invalid" | "revoked" | "expired" | "disabled";

/**
 * Resolves a bearer token to the owning user with that user's current roles.
 * Disabled users (active = false) are rejected because findUserById only returns active users.
 */
export async function principalFromToken(token: string | null): Promise<{ ok: true; principal: McpPrincipal } | { ok: false; reason: TokenFailure }> {
  if (!token) return { ok: false, reason: "missing" };
  if (!token.startsWith(TOKEN_PREFIX) || token.length > 200) return { ok: false, reason: "invalid" };
  const hash = hashToken(token);
  const rows = await sql<TokenRow>("select * from mcp_tokens where token_hash = $1", [hash]);
  const row = rows[0];
  if (!row) return { ok: false, reason: "invalid" };
  const a = Buffer.from(row.token_hash, "hex");
  const b = Buffer.from(hash, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "invalid" };
  if (row.revoked_at) return { ok: false, reason: "revoked" };
  if (new Date(asIso(row.expires_at)).getTime() <= Date.now()) return { ok: false, reason: "expired" };
  const user = await findUserById(row.user_id);
  if (!user) return { ok: false, reason: "disabled" };
  const mode = resolveAuthMode();
  const actor = await actorFromRow(user, { authMode: mode === "cursor" ? "dev" : mode, realUserId: user.id });
  const last = row.last_used_at ? new Date(asIso(row.last_used_at)).getTime() : 0;
  if (Date.now() - last > 60_000) {
    await sql("update mcp_tokens set last_used_at = $2 where id = $1", [row.id, new Date().toISOString()]);
  }
  return { ok: true, principal: { actor, tokenId: row.id, scope: row.scope === "write" ? "write" : "read" } };
}

export function bearerFrom(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return match ? match[1] : null;
}

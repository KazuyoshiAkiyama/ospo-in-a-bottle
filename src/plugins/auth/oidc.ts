// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { createHash, randomBytes } from "node:crypto";
import { loadAuthFile } from "../../server/config";
import { asIso, sql } from "../../server/db";
import { AppError } from "../../server/errors";
import { findUserByEmail, actorFromRow } from "../../server/users";
import type { Actor } from "../../server/types";

export function oidcEnabled(): boolean {
  const file = loadAuthFile();
  return file.provider === "oidc" && Boolean(file.oidc.issuer) && Boolean(file.oidc.clientId);
}

export async function startOidc(baseUrl: string): Promise<string> {
  const file = configured();
  const issuer = file.oidc.issuer.replace(/\/$/, "");
  assertIssuer(issuer);
  await sql("delete from oidc_states where expires_at < now()");
  const discovery = await fetchJson(`${issuer}/.well-known/openid-configuration`);
  const authorization = requiredEndpoint(discovery, "authorization_endpoint", issuer);
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  await sql("insert into oidc_states (state, verifier, expires_at) values ($1, $2, $3)", [state, verifier, expires]);
  const url = new URL(authorization);
  url.searchParams.set("client_id", file.oidc.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", file.oidc.scopes || "openid email profile");
  url.searchParams.set("redirect_uri", `${baseUrl}/api/auth/oidc/callback`);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export async function finishOidc(input: { state: string; code: string; baseUrl: string }): Promise<Actor> {
  const file = configured();
  const issuer = file.oidc.issuer.replace(/\/$/, "");
  assertIssuer(issuer);
  const rows = await sql<{ verifier: string; expires_at: unknown }>(
    "delete from oidc_states where state = $1 returning verifier, expires_at",
    [input.state],
  );
  const saved = rows[0];
  if (!saved || new Date(asIso(saved.expires_at)).getTime() < Date.now()) {
    throw new AppError("ログインの状態が無効です。もう一度お試しください", 400, "oidc_state");
  }
  const discovery = await fetchJson(`${issuer}/.well-known/openid-configuration`);
  const tokenEndpoint = requiredEndpoint(discovery, "token_endpoint", issuer);
  const userinfoEndpoint = requiredEndpoint(discovery, "userinfo_endpoint", issuer);
  const secretName = file.oidc.clientSecretEnv || "OIDC_CLIENT_SECRET";
  const secret = process.env[secretName]?.trim() ?? "";
  if (!secret) throw new AppError("OIDC のクライアントシークレットが未設定です", 500, "oidc_config");
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    redirect_uri: `${input.baseUrl}/api/auth/oidc/callback`,
    client_id: file.oidc.clientId,
    client_secret: secret,
    code_verifier: saved.verifier,
  });
  const token = await fetchJson(tokenEndpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const accessToken = typeof token.access_token === "string" ? token.access_token : "";
  if (!accessToken) throw new AppError("OIDC のトークン取得に失敗しました", 502, "oidc_token");
  const profile = await fetchJson(userinfoEndpoint, { headers: { authorization: `Bearer ${accessToken}` } });
  const email = typeof profile.email === "string" ? profile.email.trim() : "";
  if (!email) throw new AppError("OIDC からメールアドレスを取得できません", 502, "oidc_profile");
  const user = await findUserByEmail(email);
  if (!user) throw new AppError("このメールアドレスは登録されていません", 403, "forbidden");
  return actorFromRow(user, { authMode: "oidc" });
}

function configured() {
  const file = loadAuthFile();
  if (!file.oidc.issuer || !file.oidc.clientId) throw new AppError("OIDC は未設定です", 404, "oidc_disabled");
  return file;
}

function assertIssuer(issuer: string): void {
  let url: URL;
  try {
    url = new URL(issuer);
  } catch {
    throw new AppError("OIDC の Issuer が不正です", 500, "oidc_config");
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new AppError("OIDC の Issuer は https を指定してください", 500, "oidc_config");
  }
}

function requiredEndpoint(discovery: Record<string, unknown>, key: string, issuer: string): string {
  const value = discovery[key];
  if (typeof value !== "string" || !value) throw new AppError("OIDC の検出情報が不足しています", 502, "oidc_discovery");
  const endpoint = new URL(value);
  if (endpoint.origin !== new URL(issuer).origin) {
    throw new AppError("OIDC のエンドポイントが Issuer と一致しません", 500, "oidc_config");
  }
  return endpoint.toString();
}

async function fetchJson(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new AppError("OIDC サーバへの接続に失敗しました", 502, "oidc_http");
  const value = (await response.json()) as unknown;
  if (!value || typeof value !== "object") throw new AppError("OIDC の応答が不正です", 502, "oidc_http");
  return value as Record<string, unknown>;
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { createHash, randomBytes } from "node:crypto";
import { loadAuthFile } from "../../server/config";
import { asIso, sql } from "../../server/db";
import { AppError } from "../../server/errors";
import { userIdFor, type VerifiedIdentity } from "../../server/identity";
import { actorFromRow, findUserById } from "../../server/users";
import { cookieSecureFromEnv } from "../../server/session";
import type { Actor } from "../../server/types";

const STATE_MINUTES = 10;
export const OIDC_STATE_COOKIE = "ospo_oidc_state";
export const OIDC_COOKIE_PATH = "/api/auth/oidc";

export function oidcStateCookieOptions() {
  return { httpOnly: true, sameSite: "lax", path: OIDC_COOKIE_PATH, secure: cookieSecureFromEnv(), maxAge: STATE_MINUTES * 60 } as const;
}

/** The public origin. Behind a proxy, request.url names the container. */
export function oidcBaseUrl(request: Request): string {
  return process.env.APP_BASE_URL?.trim().replace(/\/$/, "") || new URL(request.url).origin;
}

export async function startOidc(baseUrl: string): Promise<{ url: string; state: string }> {
  const file = configured();
  const issuer = file.oidc.issuer.replace(/\/$/, "");
  assertIssuer(issuer);
  await sql("delete from oidc_states where expires_at < now()");
  const discovery = await discover(issuer);
  const authorization = requiredEndpoint(discovery, "authorization_endpoint");
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const expires = new Date(Date.now() + STATE_MINUTES * 60 * 1000).toISOString();
  await sql("insert into oidc_states (state, verifier, expires_at) values ($1, $2, $3)", [state, verifier, expires]);
  const url = new URL(authorization);
  url.searchParams.set("client_id", file.oidc.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", file.oidc.scopes || "openid email profile");
  url.searchParams.set("redirect_uri", `${baseUrl}/api/auth/oidc/callback`);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  return { url: url.toString(), state };
}

/** Stops the start, so that a wrong setting shows in the log and not at the first sign-in. */
export async function checkIdentityProvider(pauseMs = 3000): Promise<void> {
  const { provider, oidc } = loadAuthFile();
  if (provider !== "oidc") return;
  clientSecret(oidc.clientSecretEnv);
  const issuer = oidc.issuer.replace(/\/$/, "");
  for (let left = 3; ; left--) {
    try {
      const discovery = await discover(issuer);
      for (const key of ["authorization_endpoint", "token_endpoint"]) requiredEndpoint(discovery, key);
      return;
    } catch (error) {
      if (left === 1) throw new Error(`the identity provider ${issuer} does not answer as expected: ${error instanceof Error ? error.message : String(error)}`);
      await new Promise((resolve) => setTimeout(resolve, pauseMs));
    }
  }
}

function clientSecret(name: string): string {
  const secret = process.env[name]?.trim();
  if (!secret) throw new AppError(`OIDC のクライアントシークレットが未設定です: ${name}`, 500, "oidc_config");
  return secret;
}

export async function finishOidc(input: { state: string; startedState: string | undefined; code: string; baseUrl: string }): Promise<Actor> {
  if (input.state !== input.startedState) throw new AppError("ログインの状態が無効です。もう一度お試しください", 400, "oidc_state");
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
  const discovery = await discover(issuer);
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    redirect_uri: `${input.baseUrl}/api/auth/oidc/callback`,
    client_id: file.oidc.clientId,
    client_secret: clientSecret(file.oidc.clientSecretEnv),
    code_verifier: saved.verifier,
  });
  const token = await fetchJson(requiredEndpoint(discovery, "token_endpoint"), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const claims = idTokenClaims(token.id_token, String(discovery.issuer), file.oidc.clientId);
  const unsaid = claims.email_verified === undefined && claims.xms_edov === undefined;
  if ((!claims.email || unsaid) && typeof token.access_token === "string") {
    const profile = await fetchJson(requiredEndpoint(discovery, "userinfo_endpoint"), {
      headers: { authorization: `Bearer ${token.access_token}` },
    });
    if (profile.sub !== claims.sub) throw new AppError("OIDC の応答が不正です", 502, "oidc_profile");
    if (profile.email) Object.assign(claims, { email: profile.email, email_verified: profile.email_verified, name: claims.name ?? profile.name });
  }
  const userId = await userIdFor(verifiedIdentity(claims, issuer), file.oidc.allowedDomains);
  const user = await findUserById(userId);
  if (!user) throw new AppError("ユーザーが見つかりません", 404, "not_found");
  return actorFromRow(user, { authMode: "oidc" });
}

type Claims = Record<string, unknown>;

/** The token comes straight from the token endpoint over TLS, so OpenID Connect Core 3.1.3.7 lets TLS stand in for the signature. */
function idTokenClaims(token: unknown, issuer: string, clientId: string): Claims {
  let claims: Claims;
  try {
    claims = JSON.parse(Buffer.from(String(token).split(".")[1] ?? "", "base64url").toString("utf8")) as Claims;
  } catch {
    throw new AppError("OIDC のトークン取得に失敗しました", 502, "oidc_token");
  }
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const valid =
    claims.iss === issuer &&
    audience.includes(clientId) &&
    (claims.azp === undefined || claims.azp === clientId) &&
    Number(claims.exp) * 1000 > Date.now() - 60_000 &&
    typeof claims.sub === "string" &&
    claims.sub !== "";
  if (!valid) throw new AppError("OIDC のトークンが不正です", 502, "oidc_token");
  return claims;
}

const isTrue = (value: unknown) => value === true || value === "true" || value === 1 || value === "1";

function verifiedIdentity(claims: Claims, issuer: string): VerifiedIdentity {
  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  if (!email.includes("@")) throw new AppError("OIDC からメールアドレスを取得できません", 502, "oidc_profile");
  // Microsoft Entra ID sends no email_verified. Its optional claim xms_edov says that the domain owner was verified.
  if (!isTrue(claims.email_verified) && !isTrue(claims.xms_edov)) {
    throw new AppError("メールアドレスが確認されていません", 403, "email_unverified");
  }
  // Google verifies any address, so only hd shows that the account belongs to the organization.
  const google = new URL(issuer).hostname === "accounts.google.com";
  const domain = google ? String(claims.hd ?? "") : email.slice(email.lastIndexOf("@") + 1);
  return {
    issuer,
    subject: String(claims.sub),
    email,
    name: typeof claims.name === "string" ? claims.name.trim().slice(0, 120) : "",
    domain: domain.toLowerCase(),
  };
}

async function discover(issuer: string): Promise<Record<string, unknown>> {
  const discovery = await fetchJson(`${issuer}/.well-known/openid-configuration`);
  if (String(discovery.issuer ?? "").replace(/\/$/, "") !== issuer) {
    throw new AppError("OIDC の検出情報が Issuer と一致しません", 502, "oidc_discovery");
  }
  return discovery;
}

function configured() {
  const file = loadAuthFile();
  if (!file.oidc.issuer || !file.oidc.clientId) throw new AppError("OIDC は未設定です", 404, "oidc_disabled");
  return file;
}

export function secureUrl(url: URL): boolean {
  return url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
}

function assertIssuer(issuer: string): void {
  let url: URL;
  try {
    url = new URL(issuer);
  } catch {
    throw new AppError("OIDC の Issuer が不正です", 500, "oidc_config");
  }
  if (!secureUrl(url)) {
    throw new AppError("OIDC の Issuer は https を指定してください", 500, "oidc_config");
  }
}

function requiredEndpoint(discovery: Record<string, unknown>, key: string): string {
  const value = discovery[key];
  if (typeof value !== "string" || !value) throw new AppError("OIDC の検出情報が不足しています", 502, "oidc_discovery");
  if (!URL.canParse(value) || !secureUrl(new URL(value))) {
    throw new AppError("OIDC のエンドポイントは https を指定してください", 502, "oidc_discovery");
  }
  return value;
}

async function fetchJson(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new AppError("OIDC サーバへの接続に失敗しました", 502, "oidc_http");
  const value = (await response.json()) as unknown;
  if (!value || typeof value !== "object") throw new AppError("OIDC の応答が不正です", 502, "oidc_http");
  return value as Record<string, unknown>;
}

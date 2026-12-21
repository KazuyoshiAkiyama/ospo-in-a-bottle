// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { errorResponse } from "./errors";
import { actorForViewer, actorFromSession, readCookie, resolveAuthMode } from "./session";
import { ensureBootstrapped } from "./bootstrap";
import type { Actor } from "./types";

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "cache-control": "private, no-store" } });
}

export function download(body: Buffer, contentType: string, filename: string): Response {
  const ascii = filename.replace(/[^\w.\-]+/g, "_");
  return new Response(new Uint8Array(body), {
    headers: {
      "content-type": contentType,
      "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "cache-control": "private, no-store",
    },
  });
}

function requestOrigin(value: string | null): string | null {
  if (!value || value === "null") return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function allowedOrigins(request: Request): Set<string> {
  const allowed = new Set<string>();
  const add = (value: string | null | undefined) => {
    const origin = requestOrigin(value ?? null);
    if (origin) allowed.add(origin);
  };
  add(request.url);
  const host = request.headers.get("host");
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || new URL(request.url).protocol.replace(":", "");
  if (host) add(`${proto}://${host}`);
  if (forwardedHost) add(`${proto}://${forwardedHost}`);
  add(process.env.APP_BASE_URL);
  return allowed;
}

export function assertSameOrigin(request: Request): Response | null {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;
  const denied = () => json({ error: "別のサイトからは操作できません", code: "csrf" }, 403);
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return denied();
  if (site === "same-origin" || site === "none") return null;
  const origin = requestOrigin(request.headers.get("origin")) ?? requestOrigin(request.headers.get("referer"));
  if (!origin) return denied();
  if (!allowedOrigins(request).has(origin)) return denied();
  return null;
}

export async function actorFromRequest(request: Request): Promise<Actor | Response> {
  await ensureBootstrapped();
  if (resolveAuthMode() === "cursor") {
    const { getIdentity } = (await import("../../cursor/identity.js")) as {
      getIdentity: (input: unknown) => Promise<{
        verified?: boolean;
        kind?: string;
        sub?: string;
        stage?: string;
        email?: string;
        name?: string;
      }>;
    };
    const identity = await getIdentity(request);
    if (!identity?.verified) return json({ error: "サインインが必要です", code: "unauthorized" }, 401);
    if (identity.kind === "key") return json({ error: "人の操作で開いてください", code: "forbidden" }, 403);
    return actorForViewer({
      sub: String(identity.sub),
      stage: identity.stage === "preview" ? "preview" : "production",
      email: identity.email,
      name: identity.name,
    });
  }
  const sessionId = readCookie(request, "ospo_session");
  if (!sessionId) return json({ error: "ログインが必要です", code: "unauthorized" }, 401);
  const actor = await actorFromSession(sessionId);
  if (!actor) return json({ error: "ログインが必要です", code: "unauthorized" }, 401);
  return actor;
}

export async function withActor(request: Request, fn: (actor: Actor) => Promise<Response>): Promise<Response> {
  const denied = assertSameOrigin(request);
  if (denied) return denied;
  try {
    const actor = await actorFromRequest(request);
    if (actor instanceof Response) return actor;
    return await fn(actor);
  } catch (error) {
    return errorResponse(error);
  }
}

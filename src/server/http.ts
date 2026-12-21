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

export function assertSameOrigin(request: Request): Response | null {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return null;
  if (site) return json({ error: "別のサイトからは操作できません", code: "csrf" }, 403);
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return json({ error: "別のサイトからは操作できません", code: "csrf" }, 403);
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
        appVisibility?: string;
        teamRole?: string;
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
      ownerAdmin: identity.appVisibility === "private" || identity.teamRole === "admin",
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

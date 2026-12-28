// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AsyncLocalStorage } from "node:async_hooks";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { ensureBootstrapped } from "../bootstrap";
import { mcpEnabled } from "../features";
import { authFailureLimit, peek, take, tokenLimit } from "./rate-limit";
import { buildMcpServer } from "./server";
import { bearerFrom, principalFromToken, type McpPrincipal } from "./tokens";

const MAX_BODY_BYTES = 1024 * 1024;

function rpcError(status: number, code: number, message: string, headers: Record<string, string> = {}): Response {
  return Response.json(
    { jsonrpc: "2.0", error: { code, message }, id: null },
    { status, headers: { "cache-control": "no-store", ...headers } },
  );
}

function originOf(value: string | null | undefined): string | null {
  if (!value || value === "null") return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/** Origins that belong to this portal: its configured public URL and the host the request arrived on. */
export function allowedOrigins(request: Request): Set<string> {
  const allowed = new Set<string>();
  const add = (value: string | null | undefined) => {
    const origin = originOf(value ?? null);
    if (origin) allowed.add(origin);
  };
  add(process.env.APP_BASE_URL);
  for (const extra of (process.env.OSPO_MCP_ALLOWED_ORIGINS ?? "").split(/[,\s]+/)) add(extra);
  const host = request.headers.get("host");
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = forwardedProto || new URL(request.url).protocol.replace(":", "");
  if (host) {
    add(`${proto}://${host}`);
    add(`https://${host}`);
    add(`http://${host}`);
  }
  if (forwardedHost) {
    add(`${proto}://${forwardedHost}`);
    add(`https://${forwardedHost}`);
  }
  add(request.url);
  return allowed;
}

/**
 * MCP Streamable HTTP requires servers to validate Origin to prevent DNS rebinding.
 * Requests without an Origin header (non-browser MCP clients) pass. A present Origin must be this portal.
 */
export function checkOrigin(request: Request): Response | null {
  const origin = request.headers.get("origin");
  if (origin === null) return null;
  const parsed = originOf(origin);
  if (!parsed || !allowedOrigins(request).has(parsed)) return rpcError(403, -32000, "Forbidden: invalid Origin");
  return null;
}

function clientAddress(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

// The SDK hands the legacy (2025-era) leg a different Request object, so the principal travels in async context.
const principals = new AsyncLocalStorage<McpPrincipal>();

const handler = createMcpHandler(
  async (ctx) => {
    const principal = principals.getStore();
    if (!principal) throw new Error("mcp: request is not authenticated");
    return buildMcpServer({ actor: principal.actor, scope: principal.scope, tokenId: principal.tokenId });
  },
  {
    legacy: "stateless",
    maxRequestBodySize: MAX_BODY_BYTES,
    onerror: (e) => console.error("mcp-sdk:", e?.stack ?? e),
  },
);

export function mcpNotFound(): Response {
  return Response.json({ error: "見つかりません", code: "not_found" }, { status: 404, headers: { "cache-control": "no-store" } });
}

export async function handleMcpRequest(request: Request): Promise<Response> {
  if (!mcpEnabled()) return mcpNotFound();
  const originDenied = checkOrigin(request);
  if (originDenied) return originDenied;
  if (request.method !== "POST") {
    return rpcError(405, -32000, "Method not allowed.", { allow: "POST" });
  }
  await ensureBootstrapped();
  const address = clientAddress(request);
  if (!peek(`authfail:${address}`, authFailureLimit())) {
    return rpcError(429, -32000, "Too many failed authentication attempts", { "retry-after": "60" });
  }
  const result = await principalFromToken(bearerFrom(request));
  if (!result.ok) {
    take(`authfail:${address}`, authFailureLimit());
    return rpcError(401, -32001, "Unauthorized: a valid personal access token is required", {
      "www-authenticate": 'Bearer realm="ospo-in-a-bottle-mcp", error="invalid_token"',
    });
  }
  const limited = take(`token:${result.principal.tokenId}`, tokenLimit());
  if (!limited.ok) return rpcError(429, -32000, "Too many requests", { "retry-after": String(limited.retryAfter) });

  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BODY_BYTES) return rpcError(413, -32000, "Request body too large");

  {
    const response = await principals.run(result.principal, () => handler.fetch(request));
    const headers = new Headers(response.headers);
    headers.set("cache-control", "no-store");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
}

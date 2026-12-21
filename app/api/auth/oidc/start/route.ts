// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { startOidc } from "@/src/plugins/auth/oidc";
import { errorResponse } from "@/src/server/errors";
import { json } from "@/src/server/http";
import { resolveAuthMode } from "@/src/server/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    if (resolveAuthMode() !== "oidc") return json({ error: "OIDC は無効です", code: "oidc_disabled" }, 404);
    const url = await startOidc(baseUrl(request));
    return Response.redirect(url);
  } catch (error) {
    return errorResponse(error);
  }
}

function baseUrl(request: Request): string {
  const configured = process.env.APP_BASE_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  return new URL(request.url).origin;
}

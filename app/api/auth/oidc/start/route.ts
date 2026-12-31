// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { OIDC_STATE_COOKIE, oidcBaseUrl, oidcStateCookieOptions, startOidc } from "@/src/plugins/auth/oidc";
import { ensureBootstrapped } from "@/src/server/bootstrap";
import { errorResponse } from "@/src/server/errors";
import { json } from "@/src/server/http";
import { resolveAuthMode } from "@/src/server/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    if (resolveAuthMode() !== "oidc") return json({ error: "OIDC は無効です", code: "oidc_disabled" }, 404);
    await ensureBootstrapped();
    const { url, state } = await startOidc(oidcBaseUrl(request));
    const jar = await cookies();
    jar.set(OIDC_STATE_COOKIE, state, oidcStateCookieOptions());
    return NextResponse.redirect(url);
  } catch (error) {
    return errorResponse(error);
  }
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { finishOidc, OIDC_COOKIE_PATH, OIDC_STATE_COOKIE, oidcBaseUrl } from "@/src/plugins/auth/oidc";
import { ensureBootstrapped } from "@/src/server/bootstrap";
import { AppError } from "@/src/server/errors";
import { createSession, resolveAuthMode, sessionCookie } from "@/src/server/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const base = oidcBaseUrl(request);
  const login = new URL("/login?error=1", base);
  try {
    if (resolveAuthMode() !== "oidc") return NextResponse.redirect(login);
    await ensureBootstrapped();
    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const jar = await cookies();
    const started = jar.get(OIDC_STATE_COOKIE)?.value;
    jar.delete({ name: OIDC_STATE_COOKIE, path: OIDC_COOKIE_PATH });
    if (!code || !state || state !== started) return NextResponse.redirect(login);
    const actor = await finishOidc({ code, state, baseUrl: base });
    const id = await createSession(actor.id);
    const cookie = sessionCookie(id);
    jar.set(cookie.name, cookie.value, cookie.options);
    return NextResponse.redirect(new URL("/", base));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "oidc failed");
    if (error instanceof AppError && error.status === 403) login.searchParams.set("error", "denied");
    return NextResponse.redirect(login);
  }
}

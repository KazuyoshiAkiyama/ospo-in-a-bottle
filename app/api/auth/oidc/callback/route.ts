// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { finishOidc } from "@/src/plugins/auth/oidc";
import { ensureBootstrapped } from "@/src/server/bootstrap";
import { createSession, resolveAuthMode, sessionCookie } from "@/src/server/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const login = new URL("/login?error=1", request.url);
  try {
    if (resolveAuthMode() !== "oidc") return NextResponse.redirect(login);
    await ensureBootstrapped();
    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    if (!code || !state) return NextResponse.redirect(login);
    const actor = await finishOidc({ code, state, baseUrl: baseUrl(request) });
    const id = await createSession(actor.id);
    const cookie = sessionCookie(id);
    const jar = await cookies();
    jar.set(cookie.name, cookie.value, cookie.options);
    return NextResponse.redirect(new URL("/", request.url));
  } catch {
    return NextResponse.redirect(login);
  }
}

function baseUrl(request: Request): string {
  const configured = process.env.APP_BASE_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  return new URL(request.url).origin;
}

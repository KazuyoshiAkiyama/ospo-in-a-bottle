// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { cookies } from "next/headers";
import { ensureBootstrapped } from "@/src/server/bootstrap";
import { errorResponse } from "@/src/server/errors";
import { assertSameOrigin, json } from "@/src/server/http";
import { createSession, loginDemo, loginWithPassword, sessionCookie } from "@/src/server/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const denied = assertSameOrigin(request);
  if (denied) return denied;
  try {
    await ensureBootstrapped();
    const body = (await request.json().catch(() => null)) as { userId?: string; email?: string; password?: string } | null;
    const actor = body?.userId
      ? await loginDemo(String(body.userId))
      : await loginWithPassword(String(body?.email ?? ""), String(body?.password ?? ""));
    const id = await createSession(actor.id);
    const cookie = sessionCookie(id);
    const jar = await cookies();
    jar.set(cookie.name, cookie.value, cookie.options);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

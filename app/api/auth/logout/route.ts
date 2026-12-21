// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { cookies } from "next/headers";
import { assertSameOrigin, json } from "@/src/server/http";
import { deleteSession, readCookie, sessionCookie } from "@/src/server/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const denied = assertSameOrigin(request);
  if (denied) return denied;
  const sessionId = readCookie(request, "ospo_session");
  if (sessionId) await deleteSession(sessionId);
  const cookie = sessionCookie("");
  const jar = await cookies();
  jar.set(cookie.name, "", { ...cookie.options, maxAge: 0 });
  return json({ ok: true });
}

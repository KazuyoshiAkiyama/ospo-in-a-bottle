// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError, errorResponse } from "@/src/server/errors";
import { actorFromRequest, assertSameOrigin, json } from "@/src/server/http";
import { actAs, readCookie } from "@/src/server/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const denied = assertSameOrigin(request);
  if (denied) return denied;
  try {
    const actor = await actorFromRequest(request);
    if (actor instanceof Response) return actor;
    const body = (await request.json().catch(() => null)) as { userId?: string } | null;
    if (!body?.userId) throw new AppError("ユーザーが指定されていません", 400, "validation");
    await actAs(actor, String(body.userId), readCookie(request, "ospo_session"));
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

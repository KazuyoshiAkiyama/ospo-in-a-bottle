// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { archiveEvent, publishEvent, rejectEvent } from "@/src/server/events";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return withActor(request, async (actor) => {
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as { action?: string } | null;
    if (body?.action === "publish") {
      await publishEvent({ actor, eventId: id });
      return json({ ok: true });
    }
    if (body?.action === "reject") {
      await rejectEvent({ actor, eventId: id });
      return json({ ok: true });
    }
    if (body?.action === "archive") {
      await archiveEvent({ actor, eventId: id });
      return json({ ok: true });
    }
    throw new AppError("操作が不正です", 400, "validation");
  });
}

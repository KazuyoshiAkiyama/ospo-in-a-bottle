// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { updateEventCatalog } from "@/src/server/event-board";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as {
      eventId?: string;
      format?: string;
      cfpUrl?: string;
      cfpDeadline?: string;
      endsOn?: string;
      limits?: Record<string, unknown>;
    } | null;
    if (!body?.eventId) throw new AppError("イベントが見つかりません", 404, "not_found");
    await updateEventCatalog({ actor, ...body, eventId: body.eventId });
    return json({ ok: true });
  });
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { createAttendanceDraft, createTalkDraft } from "@/src/server/event-board";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as { eventId?: string; type?: string; purpose?: string } | null;
    if (!body?.eventId) throw new AppError("イベントが見つかりません", 404, "not_found");
    if (body.type === "event_talk") return json(await createTalkDraft({ actor, eventId: body.eventId }));
    if (body.type === "event_attendance" || !body.type) {
      return json(await createAttendanceDraft({ actor, eventId: body.eventId, purpose: body.purpose }));
    }
    throw new AppError("申請種別が不正です", 400, "validation");
  });
}

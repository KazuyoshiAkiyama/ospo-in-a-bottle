// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { createApplication } from "@/src/server/applications";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import type { AppType } from "@/src/server/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as {
      type?: string;
      fiscalYear?: number;
      data?: unknown;
      submit?: boolean;
      eventId?: string;
      managerId?: string | null;
    } | null;
    if (
      body?.type !== "contribution" &&
      body?.type !== "publication" &&
      body?.type !== "event_attendance" &&
      body?.type !== "event_talk" &&
      body?.type !== "sponsorship"
    ) {
      throw new AppError("申請種別が不正です", 400, "validation");
    }
    if ((body.type === "event_attendance" || body.type === "event_talk") && body.eventId && body.submit !== true) {
      const { findOpenEventApplication } = await import("@/src/server/event-board");
      const open = await findOpenEventApplication(actor, body.eventId, body.type);
      if (open) throw new AppError("このイベントの申請はすでにあります。申請の一覧から開いてください", 409, "duplicate");
    }
    const created = await createApplication({
      actor,
      type: body.type as AppType,
      fiscalYear: Number(body.fiscalYear),
      data: body.data,
      submit: body.submit === true,
      eventId: body.eventId,
      managerId: body.managerId,
    });
    return json(created);
  });
}

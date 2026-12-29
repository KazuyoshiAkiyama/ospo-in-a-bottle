// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { listMyCfpDrafts, openCfpDraft, upsertCfpDraft, type CfpFields } from "@/src/server/cfp";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => json({ drafts: await listMyCfpDrafts(actor) }));
}

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as
      | { eventId?: string; fields?: Partial<CfpFields>; checklist?: Record<string, unknown>; result?: string }
      | null;
    if (!body?.eventId) throw new AppError("イベントが見つかりません", 404, "not_found");
    if (body.fields || body.checklist || body.result) {
      return json(await upsertCfpDraft({ actor, eventId: body.eventId, fields: body.fields, checklist: body.checklist, result: body.result }));
    }
    return json(await openCfpDraft({ actor, eventId: body.eventId }));
  });
}

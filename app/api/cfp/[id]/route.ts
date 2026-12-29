// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { commentOnCfpDraft, createTalkApplicationFromCfp, getCfpDraft, shareCfpDraft, updateCfpDraft, type CfpFields } from "@/src/server/cfp";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return withActor(request, async (actor) => {
    const { id } = await context.params;
    return json(await getCfpDraft(actor, id));
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return withActor(request, async (actor) => {
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      fields?: Partial<CfpFields>;
      checklist?: Record<string, unknown>;
      result?: string;
      saveBioAsDefault?: boolean;
      userId?: string;
      body?: string;
    } | null;
    const action = body?.action ?? "save";
    if (action === "save") {
      return json(
        await updateCfpDraft({
          actor,
          draftId: id,
          fields: body?.fields,
          checklist: body?.checklist,
          result: body?.result,
          saveBioAsDefault: body?.saveBioAsDefault === true,
        }),
      );
    }
    if (action === "share" || action === "unshare") {
      return json(await shareCfpDraft({ actor, draftId: id, userId: body?.userId ?? "", remove: action === "unshare" }));
    }
    if (action === "comment") return json(await commentOnCfpDraft({ actor, draftId: id, body: body?.body ?? "" }));
    if (action === "to_talk") return json(await createTalkApplicationFromCfp({ actor, draftId: id }));
    throw new AppError("操作が不正です", 400, "validation");
  });
}

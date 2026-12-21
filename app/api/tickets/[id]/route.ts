// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { answerTicket, assignTicket, closeTicket, convertTicket } from "@/src/server/tickets";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as { action?: string; answer?: string; targetWorkflow?: string } | null;
    if (body?.action === "assign") return json(await assignTicket({ actor, ticketId: id }));
    if (body?.action === "answer") return json(await answerTicket({ actor, ticketId: id, answer: body.answer ?? "" }));
    if (body?.action === "close") return json(await closeTicket({ actor, ticketId: id }));
    if (body?.action === "convert") {
      if (!body.targetWorkflow) throw new AppError("変換先を選んでください", 400, "validation");
      return json(await convertTicket({ actor, ticketId: id, targetWorkflow: body.targetWorkflow }));
    }
    throw new AppError("操作が不正です", 400, "validation");
  });
}

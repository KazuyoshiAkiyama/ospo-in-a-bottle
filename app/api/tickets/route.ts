// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { createTicket, listTickets } from "@/src/server/tickets";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => {
    const status = new URL(request.url).searchParams.get("status") ?? undefined;
    return json(await listTickets(actor, status));
  });
}

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as {
      title?: string;
      body?: string;
      relatedRepoUrl?: string;
      category?: string;
    } | null;
    if (!body?.title || !body.body) throw new AppError("件名と内容を入力してください", 400, "validation");
    return json(await createTicket({ actor, title: body.title, body: body.body, relatedRepoUrl: body.relatedRepoUrl, category: body.category }));
  });
}

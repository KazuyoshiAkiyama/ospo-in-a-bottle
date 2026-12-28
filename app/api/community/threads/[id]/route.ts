// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { json, withActor } from "@/src/server/http";
import { getCommunityThread, replyCommunityPost, setCommunityThreadMuted } from "@/src/server/community";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  return withActor(request, async (actor) => {
    const { id } = await context.params;
    const markRead = new URL(request.url).searchParams.get("peek") !== "1";
    return json(await getCommunityThread(actor, id, { markRead }));
  });
}

export async function POST(request: Request, context: Context) {
  return withActor(request, async (actor) => {
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as { body?: unknown; replyToId?: string | null; muted?: unknown };
    if (typeof body.muted === "boolean") return json(await setCommunityThreadMuted(actor, id, body.muted));
    return json(await replyCommunityPost(actor, { threadId: id, body: body.body, replyToId: body.replyToId ?? null }), 201);
  });
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { json, withActor } from "@/src/server/http";
import { reactCommunityPost } from "@/src/server/community";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withActor(request, async (actor) => {
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as { kind?: unknown };
    return json(await reactCommunityPost(actor, id, body.kind));
  });
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { json, withActor } from "@/src/server/http";
import { deleteCommunityPost, editCommunityPost } from "@/src/server/community";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withActor(request, async (actor) => {
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as { body?: unknown; tags?: unknown };
    return json(await editCommunityPost(actor, id, { body: body.body, tags: body.tags }));
  });
}

export async function DELETE(request: Request, context: Context) {
  return withActor(request, async (actor) => {
    const { id } = await context.params;
    return json(await deleteCommunityPost(actor, id));
  });
}

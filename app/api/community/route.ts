// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { json, withActor } from "@/src/server/http";
import { createCommunityPost, listCommunityTimeline } from "@/src/server/community";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => {
    const params = new URL(request.url).searchParams;
    return json(
      await listCommunityTimeline(actor, {
        tag: params.get("tag") ?? undefined,
        q: params.get("q") ?? undefined,
        page: Number(params.get("page") ?? 1),
      }),
    );
  });
}

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => ({}))) as { body?: unknown; tags?: unknown };
    return json(await createCommunityPost(actor, { body: body.body, tags: body.tags }), 201);
  });
}

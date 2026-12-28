// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { createArticleDraft, listArticles, type ArticleKind } from "@/src/server/articles";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => {
    const params = new URL(request.url).searchParams;
    const kind = params.get("kind");
    const scope = params.get("scope");
    const items = await listArticles(actor, {
      kind: kind === "blog" || kind === "library" ? (kind as ArticleKind) : undefined,
      q: params.get("q") ?? undefined,
      category: params.get("category") ?? undefined,
      tag: params.get("tag") ?? undefined,
      language: params.get("lang") ?? undefined,
      scope: scope === "mine" || scope === "drafts" || scope === "all" ? scope : "published",
    });
    return json({ items });
  });
}

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) throw new AppError("入力が不正です", 400, "validation");
    const article = await createArticleDraft({
      actor,
      article: {
        kind: typeof body.kind === "string" ? body.kind : undefined,
        category: typeof body.category === "string" ? body.category : undefined,
        language: typeof body.language === "string" ? body.language : undefined,
        title: typeof body.title === "string" ? body.title : undefined,
        slug: typeof body.slug === "string" ? body.slug : undefined,
        summary: typeof body.summary === "string" ? body.summary : undefined,
        tags: Array.isArray(body.tags) || typeof body.tags === "string" ? (body.tags as string[] | string) : undefined,
        bodyMd: typeof body.bodyMd === "string" ? body.bodyMd : undefined,
      },
    });
    return json({ article }, 201);
  });
}

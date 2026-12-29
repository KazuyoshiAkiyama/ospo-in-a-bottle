// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import {
  deleteArticleDraft,
  getArticle,
  publishArticle,
  queueBlogMailing,
  requestPublication,
  returnArticle,
  unpublishArticle,
  updateArticle,
} from "@/src/server/articles";
import { mailingForArticle } from "@/src/server/blog-mail";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  return withActor(request, async (actor) => {
    const { id } = await context.params;
    const article = await getArticle(actor, id);
    const mailing = article.canMail ? await mailingForArticle(article.id) : null;
    return json({ article, mailing });
  });
}

export async function PATCH(request: Request, context: Context) {
  return withActor(request, async (actor) => {
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) throw new AppError("入力が不正です", 400, "validation");
    const text = (key: string) => (typeof body[key] === "string" ? (body[key] as string) : undefined);
    const article = await updateArticle({
      actor,
      id,
      version: Number(body.version),
      article: {
        category: text("category"),
        language: text("language"),
        title: text("title"),
        slug: text("slug"),
        summary: text("summary"),
        tags: Array.isArray(body.tags) || typeof body.tags === "string" ? (body.tags as string[] | string) : undefined,
        bodyMd: text("bodyMd"),
      },
    });
    return json({ article });
  });
}

export async function POST(request: Request, context: Context) {
  return withActor(request, async (actor) => {
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      version?: number;
      confirmChanged?: boolean;
      sendEmail?: boolean;
      note?: string;
    } | null;
    switch (body?.action) {
      case "request":
        return json({ article: await requestPublication({ actor, id, seenVersion: Number(body.version) }) });
      case "publish": {
        const result = await publishArticle({
          actor,
          id,
          seenVersion: Number(body.version),
          confirmChanged: body.confirmChanged === true,
          sendEmail: body.sendEmail === true,
        });
        const { runDueJobs } = await import("@/src/server/jobs");
        if (result.mailing) await runDueJobs(3);
        return json({ article: result.article, mailing: result.article.canMail ? await mailingForArticle(id) : null });
      }
      case "return":
        return json({ article: await returnArticle({ actor, id, note: body.note }) });
      case "unpublish":
        return json({ article: await unpublishArticle({ actor, id }) });
      case "email": {
        await queueBlogMailing({ actor, id });
        const { runDueJobs } = await import("@/src/server/jobs");
        await runDueJobs(3);
        return json({ mailing: await mailingForArticle(id) });
      }
      case "delete":
        await deleteArticleDraft({ actor, id });
        return json({ ok: true });
      default:
        throw new AppError("操作が不正です", 400, "validation");
    }
  });
}

export async function DELETE(request: Request, context: Context) {
  return withActor(request, async (actor) => {
    const { id } = await context.params;
    await deleteArticleDraft({ actor, id });
    return json({ ok: true });
  });
}

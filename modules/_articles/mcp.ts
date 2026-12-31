// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { JsonSchema, McpToolDefinition } from "@/src/server/mcp/registry";
import { DATA_NOTE, limitOf, limitProp, queryProp, requiredStr, str } from "@/src/server/mcp/tools-core";
import { createArticleDraft, getArticleBySlug, listArticles, type ArticleKind } from "./articles";

const LANGUAGE = { type: "string", enum: ["ja", "en"] };
const CATEGORY = { type: "string", enum: ["case-study", "licenses", "guides"] };

const NAMES = {
  blog: { search: "search_blog_posts", get: "get_blog_post", create: "create_blog_draft", one: "blog post", many: "blog posts" },
  library: { search: "search_library", get: "get_library_article", create: "create_library_draft", one: "library article", many: "library articles" },
} as const;

export function articleTools(kind: ArticleKind): Omit<McpToolDefinition, "module">[] {
  const names = NAMES[kind];
  const category: NonNullable<JsonSchema["properties"]> = kind === "library" ? { category: CATEGORY } : {};
  return [
    {
      name: names.search,
      title: `Search ${names.many}`,
      description: `Lists published ${names.many}, newest first. ${DATA_NOTE}`,
      inputSchema: {
        type: "object",
        properties: { ...queryProp, ...category, tag: { type: "string" }, language: LANGUAGE, ...limitProp },
        additionalProperties: false,
      },
      access: "read",
      needsAny: [`${kind}.read`],
      handler: async (args, ctx) => {
        const items = await listArticles(ctx.actor, {
          kind,
          q: str(args, "query"),
          category: str(args, "category", 40),
          tag: str(args, "tag", 60),
          language: str(args, "language", 2),
          limit: limitOf(args),
        });
        return { data: { items }, summary: `${items.length} result(s)` };
      },
    },
    {
      name: names.get,
      title: `Get a ${names.one}`,
      description: `Returns one ${names.one} as Markdown. ${DATA_NOTE}`,
      inputSchema: {
        type: "object",
        properties: { slug: { type: "string", description: `The slug as returned by ${names.search}.` } },
        required: ["slug"],
        additionalProperties: false,
      },
      access: "read",
      needsAny: [`${kind}.read`],
      handler: async (args, ctx) => {
        const { bodyHtml: _bodyHtml, ...article } = await getArticleBySlug(ctx.actor, kind, requiredStr(args, "slug"));
        return { data: article, summary: "Article" };
      },
    },
    {
      name: names.create,
      title: `Create a ${names.one} draft`,
      description: `Creates a draft ${names.one} for the current user. It is never published; the user reviews it and requests publication in the portal.`,
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string", minLength: 1, maxLength: 200 },
          bodyMd: { type: "string", description: "The text in Markdown." },
          summary: { type: "string" },
          ...category,
          language: LANGUAGE,
          tags: { type: "array", items: { type: "string" } },
        },
        required: ["title", "bodyMd", ...Object.keys(category)],
        additionalProperties: false,
      },
      access: "write",
      needsAny: [`${kind}.write`],
      handler: async (args, ctx) => {
        const created = await createArticleDraft({
          actor: ctx.actor,
          article: {
            kind,
            title: requiredStr(args, "title"),
            bodyMd: requiredStr(args, "bodyMd", 200_000),
            summary: str(args, "summary", 1000),
            category: str(args, "category", 40),
            language: str(args, "language", 2),
            tags: Array.isArray(args.tags) ? args.tags.map(String) : [],
          },
        });
        return {
          data: { id: created.id, slug: created.slug, status: created.status, path: `/${kind}/${created.slug}` },
          summary: "Draft created. It is not published.",
        };
      },
    },
  ];
}

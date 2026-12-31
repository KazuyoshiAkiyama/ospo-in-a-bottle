// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { createArticleDraft, getArticleBySlug, listArticles, type ArticleKind } from "../articles";
import { listMyCfpDrafts, upsertCfpDraft, type CfpFields } from "../cfp";
import { getCommunityThread, listCommunityTimeline } from "../community";
import type { JsonSchema, McpToolDefinition } from "./registry";
import { DATA_NOTE, int, limitOf, limitProp, queryProp, requiredStr, str } from "./tools-core";

const LANGUAGE = { type: "string", enum: ["ja", "en"] };
const CATEGORY = { type: "string", enum: ["case-study", "licenses", "guides"] };

const NAMES = {
  blog: { search: "search_blog_posts", get: "get_blog_post", create: "create_blog_draft", one: "blog post", many: "blog posts" },
  library: { search: "search_library", get: "get_library_article", create: "create_library_draft", one: "library article", many: "library articles" },
} as const;

function articleTools(kind: ArticleKind): McpToolDefinition[] {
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
      module: "articles",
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
      module: "articles",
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
      module: "articles",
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

const CFP_FIELDS = ["title", "abstract", "audience", "takeaways", "outline", "bio", "talkLength", "talkFormat"] as const satisfies readonly (keyof CfpFields)[];

export function featureTools(): McpToolDefinition[] {
  return [
    ...articleTools("blog"),
    ...articleTools("library"),
    {
      name: "list_my_cfp_drafts",
      title: "List my CFP drafts",
      description: `Lists the current user's own drafts for calls for proposals. ${DATA_NOTE}`,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      access: "read",
      needsAny: ["cfp.write.own"],
      module: "events",
      handler: async (_args, ctx) => {
        const items = await listMyCfpDrafts(ctx.actor);
        return { data: { items }, summary: `${items.length} draft(s)` };
      },
    },
    {
      name: "save_cfp_draft",
      title: "Save a CFP draft",
      description:
        "Creates or updates the current user's CFP draft for one event. Fields that are left out do not change. " +
        "Nothing is sent to the event; the user submits the proposal on the event's own site.",
      inputSchema: {
        type: "object",
        properties: {
          eventId: { type: "string", description: "The event ID (UUID) as returned by list_events." },
          ...Object.fromEntries(CFP_FIELDS.map((key) => [key, { type: "string" }])),
        },
        required: ["eventId"],
        additionalProperties: false,
      },
      access: "write",
      needsAny: ["cfp.write.own"],
      module: "events",
      handler: async (args, ctx) => {
        const fields: Partial<CfpFields> = {};
        for (const key of CFP_FIELDS) {
          const value = str(args, key, 20_000);
          if (value !== undefined) fields[key] = value;
        }
        const draft = await upsertCfpDraft({ actor: ctx.actor, eventId: requiredStr(args, "eventId", 64), fields });
        return {
          data: { id: draft.id, eventId: draft.eventId, title: draft.title, limits: draft.limits, path: `/cfp/${draft.id}` },
          summary: "Draft saved. It is not submitted.",
        };
      },
    },
    {
      name: "list_community_threads",
      title: "List community threads",
      description: `Lists community threads, the most recently active first. ${DATA_NOTE}`,
      inputSchema: {
        type: "object",
        properties: { ...queryProp, tag: { type: "string" }, page: { type: "integer", minimum: 1 } },
        additionalProperties: false,
      },
      access: "read",
      needsAny: ["community.read"],
      module: "community",
      handler: async (args, ctx) => {
        const { people: _people, ...timeline } = await listCommunityTimeline(ctx.actor, {
          q: str(args, "query"),
          tag: str(args, "tag", 40),
          page: int(args, "page"),
        });
        return { data: timeline, summary: `${timeline.items.length} thread(s)` };
      },
    },
    {
      name: "get_community_thread",
      title: "Get a community thread",
      description: `Returns one thread with its replies. It stays unread in the portal. ${DATA_NOTE}`,
      inputSchema: {
        type: "object",
        properties: { id: { type: "string", description: "The thread ID (UUID) as returned by list_community_threads." } },
        required: ["id"],
        additionalProperties: false,
      },
      access: "read",
      needsAny: ["community.read"],
      module: "community",
      handler: async (args, ctx) => ({
        data: await getCommunityThread(ctx.actor, requiredStr(args, "id", 64), { markRead: false }),
        summary: "Thread",
      }),
    },
  ];
}

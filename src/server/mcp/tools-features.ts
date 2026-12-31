// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { moduleServices } from "../../../modules/services";
import { manifests } from "../../../modules/manifests";
import { listMyCfpDrafts, upsertCfpDraft, type CfpFields } from "../cfp";
import { getCommunityThread, listCommunityTimeline } from "../community";
import type { McpToolDefinition } from "./registry";
import { DATA_NOTE, int, queryProp, requiredStr, str } from "./tools-core";

const CFP_FIELDS = ["title", "abstract", "audience", "takeaways", "outline", "bio", "talkLength", "talkFormat"] as const satisfies readonly (keyof CfpFields)[];

export function featureTools(): McpToolDefinition[] {
  return [
    ...manifests.flatMap(({ id }) => (moduleServices[id]?.mcpTools?.() ?? []).map((tool) => ({ ...tool, module: id }))),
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

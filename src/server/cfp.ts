// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { assertWritable } from "./applications";
import { appendAudit } from "./audit";
import { can, requireCapability } from "./authorize";
import { sql, withTransaction } from "./db";
import { AppError } from "./errors";
import { createTalkDraft, findOpenEventApplication, getEventCatalogEntry } from "./event-board";
import { featureEnabled, requireFeature } from "./features";
import { enqueueJob } from "./jobs";
import { tokyoToday } from "./training";
import type { Actor } from "./types";
import { sanitizeDisplayName } from "./users";
import { safeNotify } from "../plugins";
import { CFP_CHECKS, CFP_RESULTS, daysBetween, type CfpLimits, type CfpResult } from "../shared/event-catalog";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CfpFields = {
  title: string;
  abstract: string;
  audience: string;
  takeaways: string;
  outline: string;
  bio: string;
  talkLength: string;
  talkFormat: string;
};

export type CfpDraftView = CfpFields & {
  id: string;
  eventId: string;
  eventTitle: string;
  eventUrl: string;
  cfpUrl: string;
  cfpDeadline: string;
  cfpDaysLeft: number | null;
  limits: CfpLimits;
  ownerId: string;
  ownerName: string;
  checklist: Record<string, boolean>;
  result: CfpResult;
  applicationId: string | null;
  shares: { userId: string; name: string }[];
  comments: { id: string; authorId: string; authorName: string; body: string; createdAt: string }[];
  access: "owner" | "shared" | "staff";
  canEdit: boolean;
  updatedAt: string;
};

export type CfpDraftSummary = {
  id: string;
  eventId: string;
  eventTitle: string;
  cfpDeadline: string;
  title: string;
  result: CfpResult;
  ownerName: string;
  relation: "mine" | "shared";
  updatedAt: string;
};

type DraftRow = {
  id: string;
  event_id: string;
  user_id: string;
  title: string;
  abstract: string;
  audience: string;
  takeaways: string;
  outline: string;
  bio: string;
  talk_length: string;
  talk_format: string;
  checklist: string;
  result: string;
  application_id: string | null;
  updated_at: unknown;
  owner_name: string;
};

function requireWriter(actor: Actor): void {
  assertWritable(actor);
  requireCapability(actor, "cfp.write.own", "CFPの下書きを書く権限がありません");
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\r\n/g, "\n").slice(0, max) : "";
}

function parseChecklist(value: unknown): Record<string, boolean> {
  let raw: Record<string, unknown> = {};
  try {
    raw = typeof value === "string" ? (JSON.parse(value) as Record<string, unknown>) : ((value as Record<string, unknown>) ?? {});
  } catch {
    raw = {};
  }
  const out: Record<string, boolean> = {};
  for (const key of CFP_CHECKS) out[key] = raw?.[key] === true;
  return out;
}

async function loadRow(id: string): Promise<DraftRow> {
  if (!UUID_RE.test(id)) throw new AppError("CFPの下書きは見つかりません", 404, "not_found");
  const rows = await sql<DraftRow>(
    `select d.*, u.name as owner_name from cfp_drafts d join users u on u.id = d.user_id where d.id = $1`,
    [id],
  );
  if (!rows[0]) throw new AppError("CFPの下書きは見つかりません", 404, "not_found");
  return rows[0];
}

async function accessOf(actor: Actor, row: DraftRow): Promise<"owner" | "shared" | "staff" | null> {
  if (row.user_id === actor.id) return can(actor, "cfp.write.own") ? "owner" : null;
  if (can(actor, "cfp.review")) return "staff";
  if (!can(actor, "cfp.comment")) return null;
  const shared = await sql<{ user_id: string }>("select user_id from cfp_shares where draft_id = $1 and user_id = $2", [row.id, actor.id]);
  return shared[0] ? "shared" : null;
}

async function view(actor: Actor, row: DraftRow, access: "owner" | "shared" | "staff"): Promise<CfpDraftView> {
  const event = await getEventCatalogEntry(actor, row.event_id).catch(async () => {
    // Staff and shared readers may not otherwise see a candidate event; fall back to raw columns.
    const raw = await sql<{ title: string; url: string; cfp_deadline: unknown; cfp_url: string; cfp_limits: string }>(
      "select title, url, cfp_deadline, cfp_url, cfp_limits from events where id = $1",
      [row.event_id],
    );
    const { parseLimits } = await import("../shared/event-catalog");
    return {
      title: raw[0]?.title ?? "",
      url: raw[0]?.url ?? "",
      cfpUrl: raw[0]?.cfp_url || raw[0]?.url || "",
      cfpDeadline: raw[0]?.cfp_deadline ? String(raw[0].cfp_deadline).slice(0, 10) : "",
      cfpLimits: parseLimits(raw[0]?.cfp_limits ?? "{}"),
    };
  });
  const shares = await sql<{ user_id: string; name: string }>(
    "select s.user_id, u.name from cfp_shares s join users u on u.id = s.user_id where s.draft_id = $1 order by u.name",
    [row.id],
  );
  const comments = await sql<{ id: string; author_id: string; name: string; body: string; created_at: unknown }>(
    `select c.id, c.author_id, u.name, c.body, c.created_at from cfp_comments c join users u on u.id = c.author_id
     where c.draft_id = $1 order by c.created_at`,
    [row.id],
  );
  const deadline = event.cfpDeadline;
  return {
    id: row.id,
    eventId: row.event_id,
    eventTitle: event.title,
    eventUrl: event.url,
    cfpUrl: event.cfpUrl || event.url,
    cfpDeadline: deadline,
    cfpDaysLeft: deadline ? daysBetween(tokyoToday(), deadline) : null,
    limits: event.cfpLimits,
    ownerId: row.user_id,
    ownerName: sanitizeDisplayName(row.owner_name),
    title: row.title,
    abstract: row.abstract,
    audience: row.audience,
    takeaways: row.takeaways,
    outline: row.outline,
    bio: row.bio,
    talkLength: row.talk_length,
    talkFormat: row.talk_format,
    checklist: parseChecklist(row.checklist),
    result: (CFP_RESULTS as string[]).includes(row.result) ? (row.result as CfpResult) : "preparing",
    applicationId: row.application_id,
    shares: shares.map((share) => ({ userId: share.user_id, name: sanitizeDisplayName(share.name) })),
    comments: comments.map((comment) => ({
      id: comment.id,
      authorId: comment.author_id,
      authorName: sanitizeDisplayName(comment.name),
      body: comment.body,
      createdAt: String(comment.created_at ?? ""),
    })),
    access,
    canEdit: access === "owner",
    updatedAt: String(row.updated_at ?? ""),
  };
}

export async function getSpeakerBio(actor: Actor): Promise<string> {
  const rows = await sql<{ bio: string }>("select bio from speaker_profiles where user_id = $1", [actor.id]);
  return rows[0]?.bio ?? "";
}

export async function saveSpeakerBio(actor: Actor, bio: string): Promise<void> {
  requireWriter(actor);
  await sql(
    `insert into speaker_profiles (user_id, bio, updated_at) values ($1, $2, now())
     on conflict (user_id) do update set bio = excluded.bio, updated_at = now()`,
    [actor.id, text(bio, 4000)],
  );
}

/** Open (or create) the caller's CFP draft for an event. The bio starts from the reusable speaker bio. */
export async function openCfpDraft(input: { actor: Actor; eventId: string }): Promise<CfpDraftView> {
  requireFeature("cfp");
  const event = await getEventCatalogEntry(input.actor, input.eventId);
  const existing = await sql<{ id: string }>("select id from cfp_drafts where event_id = $1 and user_id = $2", [event.id, input.actor.id]);
  if (existing[0]) return getCfpDraft(input.actor, existing[0].id);
  requireWriter(input.actor);
  if (event.status !== "published") throw new AppError("登録済みのイベントだけ申請できます", 400, "validation");
  const id = randomUUID();
  const bio = await getSpeakerBio(input.actor);
  await sql(
    `insert into cfp_drafts (id, event_id, user_id, bio) values ($1, $2, $3, $4)
     on conflict (event_id, user_id) do nothing`,
    [id, event.id, input.actor.id, bio],
  );
  const row = await sql<{ id: string }>("select id from cfp_drafts where event_id = $1 and user_id = $2", [event.id, input.actor.id]);
  return getCfpDraft(input.actor, row[0]!.id);
}

/** Create a draft if missing, then update the given fields. Used by the UI and by the MCP server. */
export async function upsertCfpDraft(input: {
  actor: Actor;
  eventId: string;
  fields?: Partial<CfpFields>;
  checklist?: Record<string, unknown>;
  result?: string;
  saveBioAsDefault?: boolean;
}): Promise<CfpDraftView> {
  const draft = await openCfpDraft({ actor: input.actor, eventId: input.eventId });
  const { actor, fields, checklist, result, saveBioAsDefault } = input;
  return updateCfpDraft({ actor, draftId: draft.id, fields, checklist, result, saveBioAsDefault });
}

export async function getCfpDraft(actor: Actor, draftId: string): Promise<CfpDraftView> {
  requireFeature("cfp");
  const row = await loadRow(draftId);
  const access = await accessOf(actor, row);
  if (!access) throw new AppError("このCFPの下書きを見る権限がありません", 403, "forbidden");
  return view(actor, row, access);
}

export async function updateCfpDraft(input: {
  actor: Actor;
  draftId: string;
  fields?: Partial<CfpFields>;
  checklist?: Record<string, unknown>;
  result?: string;
  saveBioAsDefault?: boolean;
}): Promise<CfpDraftView> {
  requireFeature("cfp");
  requireWriter(input.actor);
  const row = await loadRow(input.draftId);
  if (row.user_id !== input.actor.id) throw new AppError("CFPの下書きを編集できるのは本人だけです", 403, "forbidden");
  const f = input.fields ?? {};
  const next = {
    title: f.title === undefined ? row.title : text(f.title, 500),
    abstract: f.abstract === undefined ? row.abstract : text(f.abstract, 20000),
    audience: f.audience === undefined ? row.audience : text(f.audience, 4000),
    takeaways: f.takeaways === undefined ? row.takeaways : text(f.takeaways, 4000),
    outline: f.outline === undefined ? row.outline : text(f.outline, 20000),
    bio: f.bio === undefined ? row.bio : text(f.bio, 4000),
    talkLength: f.talkLength === undefined ? row.talk_length : text(f.talkLength, 40),
    talkFormat: f.talkFormat === undefined ? row.talk_format : text(f.talkFormat, 40),
  };
  let checklist = parseChecklist(row.checklist);
  if (input.checklist) {
    for (const key of CFP_CHECKS) if (key in input.checklist) checklist[key] = input.checklist[key] === true;
  }
  let result = row.result;
  if (input.result !== undefined) {
    if (!(CFP_RESULTS as string[]).includes(input.result)) throw new AppError("結果の値が不正です", 400, "validation");
    result = input.result;
  }
  await sql(
    `update cfp_drafts set title = $2, abstract = $3, audience = $4, takeaways = $5, outline = $6, bio = $7,
       talk_length = $8, talk_format = $9, checklist = $10, result = $11, updated_at = now() where id = $1`,
    [row.id, next.title, next.abstract, next.audience, next.takeaways, next.outline, next.bio, next.talkLength, next.talkFormat, JSON.stringify(checklist), result],
  );
  if (input.saveBioAsDefault) await saveSpeakerBio(input.actor, next.bio);
  return getCfpDraft(input.actor, row.id);
}

export async function shareCfpDraft(input: { actor: Actor; draftId: string; userId: string; remove?: boolean }): Promise<CfpDraftView> {
  requireFeature("cfp");
  requireWriter(input.actor);
  const row = await loadRow(input.draftId);
  if (row.user_id !== input.actor.id) throw new AppError("共有できるのは本人だけです", 403, "forbidden");
  if (!UUID_RE.test(input.userId) || input.userId === input.actor.id) throw new AppError("共有先が不正です", 400, "validation");
  if (input.remove) {
    await sql("delete from cfp_shares where draft_id = $1 and user_id = $2", [row.id, input.userId]);
  } else {
    const user = await sql<{ id: string }>("select id from users where id = $1 and active = 1", [input.userId]);
    if (!user[0]) throw new AppError("共有先が見つかりません", 404, "not_found");
    await sql("insert into cfp_shares (draft_id, user_id) values ($1, $2) on conflict do nothing", [row.id, input.userId]);
    const event = await sql<{ title: string }>("select title from events where id = $1", [row.event_id]);
    await safeNotify({
      userId: input.userId,
      title: "CFP下書きの共有",
      body: `${sanitizeDisplayName(input.actor.name)} さんが ${event[0]?.title ?? ""} のCFP下書きを共有しました。`,
      href: `/cfp/${row.id}`,
    });
  }
  return getCfpDraft(input.actor, row.id);
}

export async function commentOnCfpDraft(input: { actor: Actor; draftId: string; body: string }): Promise<CfpDraftView> {
  requireFeature("cfp");
  assertWritable(input.actor);
  const row = await loadRow(input.draftId);
  const access = await accessOf(input.actor, row);
  if (!access) throw new AppError("このCFPの下書きを見る権限がありません", 403, "forbidden");
  const body = text(input.body, 4000).trim();
  if (!body) throw new AppError("コメントを入力してください", 400, "validation");
  await sql("insert into cfp_comments (id, draft_id, author_id, body) values ($1, $2, $3, $4)", [randomUUID(), row.id, input.actor.id, body]);
  if (row.user_id !== input.actor.id) {
    await safeNotify({
      userId: row.user_id,
      title: "CFP下書きへのコメント",
      body: `${sanitizeDisplayName(input.actor.name)} さんがCFP下書きにコメントしました。`,
      href: `/cfp/${row.id}`,
    });
  }
  return getCfpDraft(input.actor, row.id);
}

/** Turn a CFP draft into a talk request draft without retyping. Goes through the existing approval workflow. */
export async function createTalkApplicationFromCfp(input: { actor: Actor; draftId: string }): Promise<{ id: string; existing: boolean }> {
  requireFeature("cfp");
  requireWriter(input.actor);
  const row = await loadRow(input.draftId);
  if (row.user_id !== input.actor.id) throw new AppError("登壇申請にできるのは本人の下書きだけです", 403, "forbidden");
  if (row.application_id) {
    const still = await sql<{ id: string }>("select id from applications where id = $1 and status <> 'rejected'", [row.application_id]);
    if (still[0]) return { id: still[0].id, existing: true };
  }
  const open = await findOpenEventApplication(input.actor, row.event_id, "event_talk");
  let result: { id: string; existing: boolean };
  if (open) {
    result = { id: open, existing: true };
    // Fill empty talk fields of an untouched draft from the CFP text.
    const app = await sql<{ status: string; current_version: number; data: unknown }>(
      `select a.status, a.current_version, v.data from applications a
       join application_versions v on v.application_id = a.id and v.version_number = a.current_version where a.id = $1`,
      [open],
    );
    if (app[0] && (app[0].status === "draft" || app[0].status === "returned")) {
      let data: Record<string, unknown> = {};
      try {
        data = typeof app[0].data === "string" ? (JSON.parse(app[0].data) as Record<string, unknown>) : ((app[0].data as Record<string, unknown>) ?? {});
      } catch {
        data = {};
      }
      const merged = {
        ...data,
        talkTitle: typeof data.talkTitle === "string" && data.talkTitle.trim() ? data.talkTitle : row.title,
        abstract: typeof data.abstract === "string" && data.abstract.trim() ? data.abstract : row.abstract,
      };
      await sql("update application_versions set data = $1 where application_id = $2 and version_number = $3", [
        JSON.stringify(merged),
        open,
        app[0].current_version,
      ]);
    }
  } else {
    result = await createTalkDraft({ actor: input.actor, eventId: row.event_id, talkTitle: row.title, abstract: row.abstract });
  }
  await withTransaction(async (tx) => {
    await tx.query("update cfp_drafts set application_id = $2, updated_at = now() where id = $1", [row.id, result.id]);
    await appendAudit(tx, {
      entityType: "cfp_draft",
      entityId: row.id,
      actorUserId: input.actor.id,
      viewerSub: input.actor.viewerSub,
      action: "to_talk_application",
      payload: { applicationId: result.id },
    });
  });
  return result;
}

export async function listMyCfpDrafts(actor: Actor): Promise<CfpDraftSummary[]> {
  requireFeature("cfp");
  const rows = await sql<{
    id: string;
    event_id: string;
    event_title: string;
    cfp_deadline: unknown;
    title: string;
    result: string;
    owner_name: string;
    user_id: string;
    updated_at: unknown;
  }>(
    `select d.id, d.event_id, e.title as event_title, e.cfp_deadline, d.title, d.result, u.name as owner_name, d.user_id, d.updated_at
     from cfp_drafts d join events e on e.id = d.event_id join users u on u.id = d.user_id
     where (d.user_id = $1 and $2) or ($3 and d.id in (select draft_id from cfp_shares where user_id = $1))
     order by d.updated_at desc limit 200`,
    [actor.id, can(actor, "cfp.write.own"), can(actor, "cfp.comment")],
  );
  return rows.map((row) => ({
    id: row.id,
    eventId: row.event_id,
    eventTitle: row.event_title,
    cfpDeadline: row.cfp_deadline ? String(row.cfp_deadline).slice(0, 10) : "",
    title: row.title,
    result: (CFP_RESULTS as string[]).includes(row.result) ? (row.result as CfpResult) : "preparing",
    ownerName: sanitizeDisplayName(row.owner_name),
    relation: row.user_id === actor.id ? "mine" : "shared",
    updatedAt: String(row.updated_at ?? ""),
  }));
}

export async function listShareCandidates(actor: Actor): Promise<{ id: string; name: string }[]> {
  requireCapability(actor, "cfp.write.own", "CFPの下書きを書く権限がありません");
  const rows = await sql<{ id: string; name: string }>("select id, name from users where active = 1 and id <> $1 order by name limit 500", [actor.id]);
  return rows.map((row) => ({ id: row.id, name: sanitizeDisplayName(row.name) }));
}

const REMIND_DAYS = [7, 3, 1, 0];

/** Queue one reminder sweep per day. Called from the job loop. */
export async function ensureCfpReminderSweep(today = tokyoToday()): Promise<void> {
  if (!featureEnabled("cfp")) return;
  const rows = await sql<{ id: string }>(
    "select id from jobs where kind = 'cfp-reminder-sweep' and payload->>'date' = $1 limit 1",
    [today],
  );
  if (rows[0]) return;
  await enqueueJob("cfp-reminder-sweep", { date: today });
}

/** Notify authors of unsubmitted CFP drafts 7, 3, 1 and 0 days before the deadline. */
export async function runCfpReminderSweep(today = tokyoToday()): Promise<number> {
  if (!featureEnabled("cfp")) return 0;
  const rows = await sql<{ id: string; user_id: string; event_id: string; title: string; cfp_deadline: unknown }>(
    `select d.id, d.user_id, d.event_id, e.title, e.cfp_deadline from cfp_drafts d join events e on e.id = d.event_id
     where d.result = 'preparing' and e.cfp_deadline is not null and e.status = 'published'`,
  );
  let sent = 0;
  for (const row of rows) {
    const deadline = String(row.cfp_deadline).slice(0, 10);
    const left = daysBetween(today, deadline);
    if (left < 0) continue;
    const marks = REMIND_DAYS.filter((days) => left <= days);
    if (marks.length === 0) continue;
    const already = await sql<{ days_before: number }>("select days_before from cfp_reminders where draft_id = $1", [row.id]);
    const done = new Set(already.map((item) => Number(item.days_before)));
    if (marks.every((days) => done.has(days))) continue;
    for (const days of marks) {
      await sql("insert into cfp_reminders (draft_id, days_before) values ($1, $2) on conflict do nothing", [row.id, days]);
    }
    await safeNotify({
      userId: row.user_id,
      title: "CFP締切のお知らせ",
      body: left === 0 ? `${row.title} のCFPは本日締切です（${deadline}）。` : `${row.title} のCFP締切まであと${left}日です（${deadline}）。`,
      href: `/cfp/${row.id}`,
    });
    sent += 1;
  }
  return sent;
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { safeNotify } from "../plugins";
import { mentionHandles, plainText } from "../shared/community-markdown";
import { communityAccess } from "../shared/community-access";
import { assertWritable } from "./applications";
import { appendAudit } from "./audit";
import { can, requireCapability } from "./authorize";
import { asIso, sql, withTransaction, type Queryable } from "./db";
import { AppError } from "./errors";
import { requireFeature } from "./features";
import { effectiveCapabilities } from "./roles";
import type { Actor } from "./types";
import { sanitizeDisplayName } from "./users";

export const COMMUNITY_TAGS = ["question", "introduction", "event", "release", "help"] as const;
export type CommunityTag = (typeof COMMUNITY_TAGS)[number];
export const COMMUNITY_REACTIONS = ["like", "thanks", "celebrate", "idea"] as const;
export type CommunityReaction = (typeof COMMUNITY_REACTIONS)[number];

export const COMMUNITY_LIMITS = {
  postMaxLength: 2000,
  replyMaxLength: 2000,
  reasonMaxLength: 500,
  postsPerTenMinutes: 5,
  repliesPerTenMinutes: 20,
  reportsPerHour: 10,
  pageSize: 15,
  maxMentions: 10,
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CommunityPerson = { id: string; name: string; handle: string };

export type CommunityPostView = {
  id: string;
  threadId: string;
  isRoot: boolean;
  author: CommunityPerson;
  body: string;
  tags: CommunityTag[];
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  hidden: boolean;
  mine: boolean;
  canEdit: boolean;
  canDelete: boolean;
  replyTo: { id: string; name: string } | null;
  reactions: { kind: CommunityReaction; count: number; mine: boolean }[];
  reportCount: number;
};

export type CommunityThreadSummary = CommunityPostView & {
  replyCount: number;
  lastActivityAt: string;
  pinned: boolean;
  locked: boolean;
  unread: boolean;
  muted: boolean;
  participants: CommunityPerson[];
};

export type CommunityThread = { root: CommunityThreadSummary; replies: CommunityPostView[] };

export type CommunityTimeline = {
  items: CommunityThreadSummary[];
  page: number;
  pageSize: number;
  total: number;
  pages: number;
  unreadThreads: number;
  people: CommunityPerson[];
};

type PostRow = {
  id: string;
  thread_id: string;
  parent_id: string | null;
  reply_to_id: string | null;
  author_id: string;
  author_name: string;
  author_email: string;
  body: string;
  tags: unknown;
  pinned_at: string | null;
  locked_at: string | null;
  hidden_at: string | null;
  deleted_at: string | null;
  edited_at: string | null;
  last_activity_at: string;
  created_at: string;
  reply_to_name?: string | null;
};

const SELECT = `select p.id, p.thread_id, p.parent_id, p.reply_to_id, p.author_id, u.name as author_name, u.email as author_email,
  p.body, p.tags, p.pinned_at, p.locked_at, p.hidden_at, p.deleted_at, p.edited_at, p.last_activity_at, p.created_at,
  ru.name as reply_to_name
  from community_posts p
  join users u on u.id = p.author_id
  left join community_posts rp on rp.id = p.reply_to_id
  left join users ru on ru.id = rp.author_id`;

function requireCommunity(actor: Actor): void {
  requireFeature("community");
  requireCapability(actor, "community.read", "コミュニティを見る権限がありません");
}

export function handleOf(email: string): string {
  return String(email ?? "").split("@")[0].toLowerCase();
}

function person(id: string, name: string, email: string): CommunityPerson {
  return { id, name: sanitizeDisplayName(name), handle: handleOf(email) };
}

function requirePoster(actor: Actor): void {
  requireCapability(actor, "community.post", "コミュニティに投稿する権限がありません");
}

function notFound(): AppError {
  return new AppError("投稿が見つかりません", 404, "not_found");
}

function parseTags(value: unknown): CommunityTag[] {
  let list: unknown = value;
  if (typeof value === "string") {
    try {
      list = JSON.parse(value);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list.filter((tag): tag is CommunityTag => (COMMUNITY_TAGS as readonly string[]).includes(String(tag)));
}

function cleanTags(input: unknown): CommunityTag[] {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) throw new AppError("タグの指定が不正です", 400, "validation");
  const tags = [...new Set(input.map((tag) => String(tag)))];
  for (const tag of tags) {
    if (!(COMMUNITY_TAGS as readonly string[]).includes(tag)) throw new AppError("タグの指定が不正です", 400, "validation");
  }
  if (tags.length > 3) throw new AppError("タグは3つまでです", 400, "validation");
  return tags as CommunityTag[];
}

function cleanBody(input: unknown, max: number): string {
  const body = String(input ?? "").replace(/\r\n?/g, "\n").trim();
  if (!body) throw new AppError("本文を入力してください", 400, "validation");
  if (body.length > max) throw new AppError(`本文は${max}文字までです`, 400, "too_long");
  return body;
}

async function enforceRate(actor: Actor, root: boolean): Promise<void> {
  const limit = root ? COMMUNITY_LIMITS.postsPerTenMinutes : COMMUNITY_LIMITS.repliesPerTenMinutes;
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const rows = await sql<{ n: number }>(
    `select count(*) as n from community_posts where author_id = $1 and created_at >= $2 and ${root ? "parent_id is null" : "parent_id is not null"}`,
    [actor.id, since],
  );
  if (Number(rows[0]?.n ?? 0) >= limit) {
    throw new AppError("投稿が多すぎます。しばらく待ってからもう一度お試しください", 429, "rate_limited");
  }
}

async function loadPost(id: string): Promise<PostRow> {
  if (!UUID_RE.test(id)) throw notFound();
  const rows = await sql<PostRow>(`${SELECT} where p.id = $1`, [id]);
  if (!rows[0]) throw notFound();
  return rows[0];
}

function visibleTo(actor: Actor, row: { hidden_at: string | null }): boolean {
  if (can(actor, "community.moderate")) return true;
  return !row.hidden_at;
}

/** A reply in a hidden thread is as unreadable as the thread itself. */
async function loadOpenPost(actor: Actor, id: string): Promise<PostRow> {
  const row = await loadPost(id);
  const root = row.parent_id === null ? row : await loadPost(row.thread_id);
  if (row.deleted_at || row.hidden_at || !visibleTo(actor, root)) throw notFound();
  return row;
}

function marks(ids: unknown[], offset = 0): string {
  return ids.map((_, index) => `$${index + 1 + offset}`).join(", ");
}

async function reactionsFor(actor: Actor, ids: string[]): Promise<Map<string, CommunityPostView["reactions"]>> {
  const map = new Map<string, CommunityPostView["reactions"]>();
  if (ids.length === 0) return map;
  const rows = await sql<{ post_id: string; kind: CommunityReaction; user_id: string }>(
    `select post_id, kind, user_id from community_reactions where post_id in (${marks(ids)})`,
    ids,
  );
  for (const id of ids) map.set(id, COMMUNITY_REACTIONS.map((kind) => ({ kind, count: 0, mine: false })));
  for (const row of rows) {
    const entry = map.get(row.post_id)?.find((item) => item.kind === row.kind);
    if (!entry) continue;
    entry.count += 1;
    if (row.user_id === actor.id) entry.mine = true;
  }
  return map;
}

async function reportCounts(actor: Actor, ids: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (!can(actor, "community.reports.read") || ids.length === 0) return map;
  const rows = await sql<{ post_id: string; n: number }>(
    `select post_id, count(*) as n from community_reports where post_id in (${marks(ids)}) group by post_id`,
    ids,
  );
  for (const row of rows) map.set(row.post_id, Number(row.n));
  return map;
}

function view(actor: Actor, row: PostRow, reactions: CommunityPostView["reactions"], reports: number): CommunityPostView {
  const access = communityAccess(actor.capabilities);
  const deleted = Boolean(row.deleted_at);
  const hidden = Boolean(row.hidden_at);
  const mine = row.author_id === actor.id;
  const redact = deleted || (hidden && !access.moderate);
  return {
    id: row.id,
    threadId: row.thread_id,
    isRoot: row.parent_id === null,
    author: person(row.author_id, row.author_name, row.author_email),
    body: redact ? "" : row.body,
    tags: parseTags(row.tags),
    createdAt: asIso(row.created_at),
    editedAt: row.edited_at ? asIso(row.edited_at) : null,
    deleted,
    hidden,
    mine,
    canEdit: mine && access.post && !deleted && !hidden,
    canDelete: ((mine && access.post) || access.moderate) && !deleted,
    replyTo:
      row.reply_to_id && row.reply_to_name && row.reply_to_id !== row.thread_id
        ? { id: row.reply_to_id, name: sanitizeDisplayName(row.reply_to_name) }
        : null,
    reactions: redact ? [] : reactions,
    reportCount: reports,
  };
}

export async function listCommunityPeople(actor: Actor): Promise<CommunityPerson[]> {
  requireCommunity(actor);
  const rows = await sql<{ id: string; name: string; email: string }>("select id, name, email from users where active = true order by name");
  return rows.map((row) => person(row.id, row.name, row.email));
}

async function threadStates(actor: Actor, ids: string[]): Promise<Map<string, { last_read_at: string | null; muted: number }>> {
  const map = new Map<string, { last_read_at: string | null; muted: number }>();
  if (ids.length === 0) return map;
  const rows = await sql<{ thread_id: string; last_read_at: string | null; muted: number }>(
    `select thread_id, last_read_at, muted from community_thread_state where user_id = $1 and thread_id in (${marks(ids, 1)})`,
    [actor.id, ...ids],
  );
  for (const row of rows) map.set(row.thread_id, { last_read_at: row.last_read_at ? asIso(row.last_read_at) : null, muted: Number(row.muted) });
  return map;
}

export type TimelineOptions = { tag?: string; q?: string; page?: number };

export async function listCommunityTimeline(actor: Actor, options: TimelineOptions = {}): Promise<CommunityTimeline> {
  requireCommunity(actor);
  await seedCommunityIfDemo();
  const moderator = can(actor, "community.moderate");
  const page = Math.max(1, Math.floor(Number(options.page ?? 1)) || 1);
  const pageSize = COMMUNITY_LIMITS.pageSize;
  const where: string[] = ["p.parent_id is null"];
  const params: unknown[] = [];
  if (!moderator) where.push("p.hidden_at is null");
  where.push(
    "(p.deleted_at is null or exists (select 1 from community_posts c where c.thread_id = p.id and c.parent_id is not null and c.deleted_at is null))",
  );
  const tag = String(options.tag ?? "").trim();
  if (tag && (COMMUNITY_TAGS as readonly string[]).includes(tag)) {
    params.push(`%"${tag}"%`);
    where.push(`p.tags like $${params.length}`);
  }
  const q = String(options.q ?? "").trim().slice(0, 100);
  if (q) {
    params.push(`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    const index = params.length;
    where.push(
      `((p.deleted_at is null and (p.body like $${index} escape '\\' or u.name like $${index} escape '\\')) or exists (select 1 from community_posts c join users cu on cu.id = c.author_id where c.thread_id = p.id and c.parent_id is not null and c.deleted_at is null and c.hidden_at is null and (c.body like $${index} escape '\\' or cu.name like $${index} escape '\\')))`,
    );
  }
  const clause = `where ${where.join(" and ")}`;
  const countRows = await sql<{ n: number }>(`select count(*) as n from community_posts p join users u on u.id = p.author_id ${clause}`, params);
  const total = Number(countRows[0]?.n ?? 0);
  const rows = await sql<PostRow>(
    `${SELECT} ${clause} order by (p.pinned_at is not null) desc, p.last_activity_at desc, p.created_at desc limit ${pageSize} offset ${(page - 1) * pageSize}`,
    params,
  );
  const ids = rows.map((row) => row.id);
  type ReplyRow = { thread_id: string; author_id: string; name: string; email: string; created_at: string };
  const [reactions, reports, states, replyRows] = await Promise.all([
    reactionsFor(actor, ids),
    reportCounts(actor, ids),
    threadStates(actor, ids),
    ids.length
      ? sql<ReplyRow>(
          `select c.thread_id, c.author_id, u.name, u.email, c.created_at from community_posts c join users u on u.id = c.author_id
           where c.thread_id in (${marks(ids)}) and c.parent_id is not null and c.deleted_at is null ${moderator ? "" : "and c.hidden_at is null"}
           order by c.created_at asc`,
          ids,
        )
      : Promise.resolve([] as ReplyRow[]),
  ]);
  const items = rows.map((row) => {
    const base = view(actor, row, reactions.get(row.id) ?? [], reports.get(row.id) ?? 0);
    const replies = replyRows.filter((reply) => reply.thread_id === row.id);
    const state = states.get(row.id);
    const others = [
      ...(row.author_id !== actor.id && !row.deleted_at ? [asIso(row.created_at)] : []),
      ...replies.filter((reply) => reply.author_id !== actor.id).map((reply) => asIso(reply.created_at)),
    ].sort();
    const latestOther = others[others.length - 1];
    const unread = Boolean(latestOther) && (!state?.last_read_at || latestOther > state.last_read_at);
    const participants: CommunityPerson[] = [];
    for (const reply of replies) {
      if (reply.author_id === row.author_id || participants.some((p) => p.id === reply.author_id)) continue;
      participants.push(person(reply.author_id, reply.name, reply.email));
    }
    return {
      ...base,
      replyCount: replies.length,
      lastActivityAt: asIso(row.last_activity_at),
      pinned: Boolean(row.pinned_at),
      locked: Boolean(row.locked_at),
      unread,
      muted: Boolean(state?.muted),
      participants: participants.slice(0, 4),
    };
  });
  return {
    items,
    page,
    pageSize,
    total,
    pages: Math.max(1, Math.ceil(total / pageSize)),
    unreadThreads: await countUnreadThreads(actor),
    people: await listCommunityPeople(actor),
  };
}

export async function countUnreadThreads(actor: Actor): Promise<number> {
  requireCommunity(actor);
  const moderator = can(actor, "community.moderate");
  const rows = await sql<{ n: number }>(
    `select count(distinct c.thread_id) as n
     from community_posts c
     join community_posts r on r.id = c.thread_id
     left join community_thread_state s on s.thread_id = c.thread_id and s.user_id = $1
     where c.author_id <> $1 and c.deleted_at is null and c.hidden_at is null
       and r.deleted_at is null ${moderator ? "" : "and r.hidden_at is null"}
       and (s.last_read_at is null or c.created_at > s.last_read_at)
       and (exists (select 1 from community_posts mine where mine.thread_id = c.thread_id and mine.author_id = $1)
            or exists (select 1 from community_thread_state seen where seen.thread_id = c.thread_id and seen.user_id = $1))`,
    [actor.id],
  );
  return Number(rows[0]?.n ?? 0);
}

/** Threads with new activity that involve the viewer, for the home screen and the navigation badge. */
export async function communityUnreadCount(actor: Actor): Promise<number> {
  try {
    return await countUnreadThreads(actor);
  } catch {
    return 0;
  }
}

export async function getCommunityThread(actor: Actor, threadId: string, options: { markRead?: boolean } = {}): Promise<CommunityThread> {
  requireCommunity(actor);
  const root = await loadPost(threadId);
  if (root.parent_id !== null) return getCommunityThread(actor, root.thread_id, options);
  if (!visibleTo(actor, root)) throw notFound();
  const moderator = can(actor, "community.moderate");
  const replyRows = await sql<PostRow>(`${SELECT} where p.thread_id = $1 and p.parent_id is not null order by p.created_at asc`, [root.id]);
  if (root.deleted_at && replyRows.every((row) => row.deleted_at) && !moderator) throw notFound();
  const ids = [root.id, ...replyRows.map((row) => row.id)];
  const [reactions, reports, states] = await Promise.all([reactionsFor(actor, ids), reportCounts(actor, ids), threadStates(actor, [root.id])]);
  if (options.markRead !== false && actor.stage !== "preview") await markCommunityThreadRead(actor, root.id);
  const state = states.get(root.id);
  const base = view(actor, root, reactions.get(root.id) ?? [], reports.get(root.id) ?? 0);
  const replies = replyRows.map((row) => view(actor, row, reactions.get(row.id) ?? [], reports.get(row.id) ?? 0));
  const participants: CommunityPerson[] = [];
  for (const row of replyRows) {
    if (row.author_id === root.author_id || row.deleted_at || participants.some((p) => p.id === row.author_id)) continue;
    participants.push(person(row.author_id, row.author_name, row.author_email));
  }
  return {
    root: {
      ...base,
      replyCount: replies.filter((reply) => !reply.deleted && !reply.hidden).length,
      lastActivityAt: asIso(root.last_activity_at),
      pinned: Boolean(root.pinned_at),
      locked: Boolean(root.locked_at),
      unread: false,
      muted: Boolean(state?.muted),
      participants: participants.slice(0, 4),
    },
    replies,
  };
}

export async function markCommunityThreadRead(actor: Actor, threadId: string): Promise<void> {
  const now = new Date().toISOString();
  await sql(
    `insert into community_thread_state (user_id, thread_id, last_read_at, muted) values ($1, $2, $3, 0)
     on conflict (user_id, thread_id) do update set last_read_at = excluded.last_read_at`,
    [actor.id, threadId, now],
  );
}

async function mentionedUsers(body: string, actor: Actor): Promise<{ id: string; handle: string }[]> {
  const handles = mentionHandles(body).slice(0, COMMUNITY_LIMITS.maxMentions);
  if (handles.length === 0) return [];
  const users = await sql<{ id: string; email: string }>("select id, email from users where active = true");
  return users
    .filter((user) => handles.includes(handleOf(user.email)) && user.id !== actor.id)
    .map((user) => ({ id: user.id, handle: handleOf(user.email) }));
}

/**
 * Notify through the existing notifier, without floods:
 * - never the author, never someone who muted the thread
 * - at most one notice per person and thread in 30 minutes; a later event refreshes that notice
 */
async function notifyThread(input: {
  actor: Actor;
  threadId: string;
  recipients: { id: string; kind: "mention" | "reply" }[];
  excerpt: string;
}): Promise<void> {
  const seen = new Map<string, "mention" | "reply">();
  for (const recipient of input.recipients) {
    if (recipient.id === input.actor.id) continue;
    if (seen.get(recipient.id) === "mention") continue;
    seen.set(recipient.id, recipient.kind);
  }
  if (seen.size === 0) return;
  const muted = await sql<{ user_id: string }>("select user_id from community_thread_state where thread_id = $1 and muted = 1", [input.threadId]);
  const mutedIds = new Set(muted.map((row) => row.user_id));
  const href = `/community/${input.threadId}`;
  const since = new Date(Date.now() - 30 * 60_000).toISOString();
  const author = sanitizeDisplayName(input.actor.name);
  for (const [userId, kind] of seen) {
    if (mutedIds.has(userId)) continue;
    if (!(await effectiveCapabilities({ query: sql }, userId)).has("community.read")) continue;
    const title = kind === "mention" ? "コミュニティであなたが呼ばれました" : "コミュニティに返信がありました";
    const body = `${author}: ${input.excerpt}`;
    const existing = await sql<{ id: string }>(
      "select id from notifications where user_id = $1 and href = $2 and created_at >= $3 order by created_at desc limit 1",
      [userId, href, since],
    );
    if (existing[0]) {
      await sql("update notifications set title = $1, body = $2, created_at = $3 where id = $4", [title, body, new Date().toISOString(), existing[0].id]);
      continue;
    }
    await safeNotify({ userId, title, body, href });
  }
}

function excerpt(body: string): string {
  const text = plainText(body);
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

export async function createCommunityPost(actor: Actor, input: { body: unknown; tags?: unknown }): Promise<{ id: string; threadId: string }> {
  requireCommunity(actor);
  assertWritable(actor);
  requirePoster(actor);
  const body = cleanBody(input.body, COMMUNITY_LIMITS.postMaxLength);
  const tags = cleanTags(input.tags);
  await enforceRate(actor, true);
  const id = randomUUID();
  const now = new Date().toISOString();
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into community_posts (id, thread_id, parent_id, author_id, body, tags, last_activity_at, created_at, updated_at)
       values ($1, $1, null, $2, $3, $4, $5, $5, $5)`,
      [id, actor.id, body, JSON.stringify(tags), now],
    );
    await tx.query(
      `insert into community_thread_state (user_id, thread_id, last_read_at, muted) values ($1, $2, $3, 0)
       on conflict (user_id, thread_id) do update set last_read_at = excluded.last_read_at`,
      [actor.id, id, now],
    );
  });
  const mentions = await mentionedUsers(body, actor);
  await notifyThread({ actor, threadId: id, recipients: mentions.map((user) => ({ id: user.id, kind: "mention" })), excerpt: excerpt(body) });
  return { id, threadId: id };
}

export async function replyCommunityPost(
  actor: Actor,
  input: { threadId: string; body: unknown; replyToId?: string | null },
): Promise<{ id: string; threadId: string }> {
  requireCommunity(actor);
  assertWritable(actor);
  requirePoster(actor);
  const body = cleanBody(input.body, COMMUNITY_LIMITS.replyMaxLength);
  const target = await loadPost(input.threadId);
  const root = target.parent_id === null ? target : await loadPost(target.thread_id);
  if (!visibleTo(actor, root) || root.deleted_at) throw notFound();
  if (root.locked_at) throw new AppError("このスレッドは閉じられているため、返信できません", 409, "locked");
  let replyTo: PostRow | null = null;
  if (input.replyToId && input.replyToId !== root.id) {
    replyTo = await loadPost(String(input.replyToId));
    if (replyTo.thread_id !== root.id) throw new AppError("返信先が不正です", 400, "validation");
  }
  await enforceRate(actor, false);
  const id = randomUUID();
  const now = new Date().toISOString();
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into community_posts (id, thread_id, parent_id, reply_to_id, author_id, body, last_activity_at, created_at, updated_at)
       values ($1, $2, $2, $3, $4, $5, $6, $6, $6)`,
      [id, root.id, replyTo?.id ?? root.id, actor.id, body, now],
    );
    await tx.query("update community_posts set last_activity_at = $1, updated_at = $1 where id = $2", [now, root.id]);
    await tx.query(
      `insert into community_thread_state (user_id, thread_id, last_read_at, muted) values ($1, $2, $3, 0)
       on conflict (user_id, thread_id) do update set last_read_at = excluded.last_read_at`,
      [actor.id, root.id, now],
    );
  });
  const recipients: { id: string; kind: "mention" | "reply" }[] = [];
  // Replies notify the thread author and, when answering a specific reply, that reply's author.
  if (!root.deleted_at && !root.hidden_at) recipients.push({ id: root.author_id, kind: "reply" });
  if (replyTo && !replyTo.deleted_at) recipients.push({ id: replyTo.author_id, kind: "reply" });
  for (const user of await mentionedUsers(body, actor)) recipients.push({ id: user.id, kind: "mention" });
  await notifyThread({ actor, threadId: root.id, recipients, excerpt: excerpt(body) });
  return { id, threadId: root.id };
}

export async function editCommunityPost(actor: Actor, postId: string, input: { body: unknown; tags?: unknown }): Promise<{ threadId: string }> {
  requireCommunity(actor);
  assertWritable(actor);
  requirePoster(actor);
  const row = await loadPost(postId);
  if (row.author_id !== actor.id) throw new AppError("編集できるのは自分の投稿だけです", 403, "forbidden");
  const root = row.parent_id === null ? row : await loadPost(row.thread_id);
  if (row.deleted_at || row.hidden_at || !visibleTo(actor, root)) throw notFound();
  if (root.locked_at && !can(actor, "community.moderate")) throw new AppError("このスレッドは閉じられているため、編集できません", 409, "locked");
  const body = cleanBody(input.body, row.parent_id === null ? COMMUNITY_LIMITS.postMaxLength : COMMUNITY_LIMITS.replyMaxLength);
  const tags = row.parent_id === null && input.tags !== undefined ? cleanTags(input.tags) : parseTags(row.tags);
  const now = new Date().toISOString();
  await withTransaction(async (tx) => {
    await tx.query("update community_posts set body = $1, tags = $2, edited_at = $3, updated_at = $3 where id = $4", [body, JSON.stringify(tags), now, row.id]);
    await appendAudit(tx, {
      entityType: "community_post",
      entityId: row.id,
      actorUserId: actor.id,
      viewerSub: actor.viewerSub,
      action: "edit",
      payload: { threadId: row.thread_id },
    });
  });
  const before = new Set(mentionHandles(row.body));
  const fresh = (await mentionedUsers(body, actor)).filter((user) => !before.has(user.handle));
  await notifyThread({ actor, threadId: row.thread_id, recipients: fresh.map((user) => ({ id: user.id, kind: "mention" })), excerpt: excerpt(body) });
  return { threadId: row.thread_id };
}

export async function deleteCommunityPost(actor: Actor, postId: string): Promise<{ threadId: string; rootDeleted: boolean }> {
  requireCommunity(actor);
  assertWritable(actor);
  const row = await loadPost(postId);
  const moderator = can(actor, "community.moderate");
  if (row.author_id === actor.id && !moderator) requirePoster(actor);
  if (row.author_id !== actor.id && !moderator) throw new AppError("削除できるのは自分の投稿だけです", 403, "forbidden");
  if (row.deleted_at) return { threadId: row.thread_id, rootDeleted: row.parent_id === null };
  const now = new Date().toISOString();
  await withTransaction(async (tx) => {
    await tx.query("update community_posts set deleted_at = $1, updated_at = $1 where id = $2", [now, row.id]);
    await appendAudit(tx, {
      entityType: "community_post",
      entityId: row.id,
      actorUserId: actor.id,
      viewerSub: actor.viewerSub,
      action: row.author_id === actor.id ? "delete" : "moderator_delete",
      payload: { threadId: row.thread_id, authorId: row.author_id },
    });
  });
  return { threadId: row.thread_id, rootDeleted: row.parent_id === null };
}

export async function reactCommunityPost(actor: Actor, postId: string, kind: unknown): Promise<{ kind: CommunityReaction; on: boolean }> {
  requireCommunity(actor);
  assertWritable(actor);
  requireCapability(actor, "community.react", "リアクションを付ける権限がありません");
  const reaction = String(kind ?? "") as CommunityReaction;
  if (!COMMUNITY_REACTIONS.includes(reaction)) throw new AppError("リアクションの種類が不正です", 400, "validation");
  const row = await loadOpenPost(actor, postId);
  const existing = await sql<{ kind: string }>("select kind from community_reactions where post_id = $1 and user_id = $2 and kind = $3", [
    row.id,
    actor.id,
    reaction,
  ]);
  if (existing[0]) {
    await sql("delete from community_reactions where post_id = $1 and user_id = $2 and kind = $3", [row.id, actor.id, reaction]);
    return { kind: reaction, on: false };
  }
  await sql("insert into community_reactions (post_id, user_id, kind, created_at) values ($1, $2, $3, $4)", [row.id, actor.id, reaction, new Date().toISOString()]);
  return { kind: reaction, on: true };
}

export async function setCommunityThreadMuted(actor: Actor, threadId: string, muted: boolean): Promise<{ muted: boolean }> {
  requireCommunity(actor);
  assertWritable(actor);
  const root = await loadPost(threadId);
  if (root.parent_id !== null || !visibleTo(actor, root)) throw notFound();
  await sql(
    `insert into community_thread_state (user_id, thread_id, last_read_at, muted) values ($1, $2, null, $3)
     on conflict (user_id, thread_id) do update set muted = excluded.muted`,
    [actor.id, root.id, muted ? 1 : 0],
  );
  return { muted };
}

export type ModerationAction = "pin" | "unpin" | "hide" | "restore" | "lock" | "unlock";

export async function moderateCommunityPost(actor: Actor, postId: string, action: unknown, reason?: unknown): Promise<{ threadId: string }> {
  requireCommunity(actor);
  assertWritable(actor);
  requireCapability(actor, "community.moderate", "コミュニティの投稿を管理する権限がありません");
  const act = String(action ?? "") as ModerationAction;
  if (!["pin", "unpin", "hide", "restore", "lock", "unlock"].includes(act)) throw new AppError("操作が不正です", 400, "validation");
  const row = await loadPost(postId);
  if ((act === "pin" || act === "unpin" || act === "lock" || act === "unlock") && row.parent_id !== null) {
    throw new AppError("固定とロックはスレッドの最初の投稿にだけできます", 400, "validation");
  }
  const now = new Date().toISOString();
  const note = String(reason ?? "").trim().slice(0, COMMUNITY_LIMITS.reasonMaxLength);
  await withTransaction(async (tx: Queryable) => {
    if (act === "pin") await tx.query("update community_posts set pinned_at = $1, pinned_by = $2 where id = $3", [now, actor.id, row.id]);
    if (act === "unpin") await tx.query("update community_posts set pinned_at = null, pinned_by = null where id = $1", [row.id]);
    if (act === "hide") await tx.query("update community_posts set hidden_at = $1, hidden_by = $2 where id = $3", [now, actor.id, row.id]);
    if (act === "restore") await tx.query("update community_posts set hidden_at = null, hidden_by = null where id = $1", [row.id]);
    if (act === "lock") await tx.query("update community_posts set locked_at = $1, locked_by = $2 where id = $3", [now, actor.id, row.id]);
    if (act === "unlock") await tx.query("update community_posts set locked_at = null, locked_by = null where id = $1", [row.id]);
    await appendAudit(tx, {
      entityType: "community_post",
      entityId: row.id,
      actorUserId: actor.id,
      viewerSub: actor.viewerSub,
      action: `moderate_${act}`,
      comment: note,
      payload: { threadId: row.thread_id, authorId: row.author_id },
    });
  });
  return { threadId: row.thread_id };
}

export async function reportCommunityPost(actor: Actor, postId: string, reason: unknown): Promise<{ ticketId: string }> {
  requireCommunity(actor);
  assertWritable(actor);
  requireCapability(actor, "community.report", "コミュニティの投稿を報告する権限がありません");
  const row = await loadOpenPost(actor, postId);
  if (row.author_id === actor.id) throw new AppError("自分の投稿は報告できません", 400, "validation");
  const text = String(reason ?? "").trim();
  if (!text) throw new AppError("報告の理由を入力してください", 400, "validation");
  if (text.length > COMMUNITY_LIMITS.reasonMaxLength) throw new AppError("理由が長すぎます", 400, "too_long");
  const since = new Date(Date.now() - 60 * 60_000).toISOString();
  const recent = await sql<{ n: number }>("select count(*) as n from community_reports where reporter_id = $1 and created_at >= $2", [actor.id, since]);
  if (Number(recent[0]?.n ?? 0) >= COMMUNITY_LIMITS.reportsPerHour) {
    throw new AppError("報告が多すぎます。しばらく待ってからもう一度お試しください", 429, "rate_limited");
  }
  const duplicate = await sql<{ id: string }>("select id from community_reports where post_id = $1 and reporter_id = $2", [row.id, actor.id]);
  if (duplicate[0]) throw new AppError("この投稿はすでに報告しています", 409, "duplicate");
  const reportId = randomUUID();
  const ticketId = randomUUID();
  const link = `/community/${row.thread_id}#post-${row.id}`;
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into tickets (id, title, body, category, requester_id, related_repo_url, status)
       values ($1, $2, $3, 'other', $4, '', 'new')`,
      [
        ticketId,
        "コミュニティ投稿の報告",
        `報告された投稿: ${link}\n投稿者: ${sanitizeDisplayName(row.author_name)}\n\n投稿の本文:\n${row.body}\n\n報告の理由:\n${text}`,
        actor.id,
      ],
    );
    await tx.query("insert into community_reports (id, post_id, reporter_id, reason, ticket_id, created_at) values ($1, $2, $3, $4, $5, $6)", [
      reportId,
      row.id,
      actor.id,
      text,
      ticketId,
      new Date().toISOString(),
    ]);
    await appendAudit(tx, {
      entityType: "community_post",
      entityId: row.id,
      actorUserId: actor.id,
      viewerSub: actor.viewerSub,
      action: "report",
      comment: text,
      payload: { threadId: row.thread_id, ticketId },
    });
  });
  await safeNotify({ capability: "community.reports.read", title: "コミュニティの投稿が報告されました", body: excerpt(row.body), href: `/tickets/${ticketId}` });
  return { ticketId };
}

let seeded = false;

/** Demo posts for local demo runs. Only when demo seeding is on and the timeline is empty. */
export async function seedCommunityIfDemo(): Promise<void> {
  if (seeded) return;
  const { demoSeedEnabled } = await import("./demo-seed");
  if (!demoSeedEnabled()) {
    seeded = true;
    return;
  }
  const count = await sql<{ n: number }>("select count(*) as n from community_posts");
  if (Number(count[0]?.n ?? 0) > 0) {
    seeded = true;
    return;
  }
  const users = await sql<{ id: string; email: string }>("select id, email from users");
  const byEmail = (prefix: string) => users.find((user) => user.email.toLowerCase().startsWith(prefix))?.id;
  const tanaka = byEmail("tanaka@");
  const suzuki = byEmail("suzuki@");
  const sato = byEmail("sato@");
  const takahashi = byEmail("takahashi@");
  if (!tanaka || !sato) return;
  seeded = true;
  const base = Date.now() - 3 * 86_400_000;
  const at = (hours: number) => new Date(base + hours * 3_600_000).toISOString();
  const roots: { author: string; body: string; tags: string[]; hours: number; pinned?: boolean }[] = [
    {
      author: sato,
      body: "**Welcome to the community timeline!**\nSay hello, ask questions, or share a release. Mention someone with @handle, for example @tanaka.",
      tags: ["introduction"],
      hours: 0,
      pinned: true,
    },
    {
      author: tanaka,
      body: "Hello! I work on internal tooling. Which license checker does the OSPO recommend for a small Node.js service?\n\n- license scan in CI\n- SBOM output",
      tags: ["introduction", "question"],
      hours: 20,
    },
    {
      author: suzuki ?? sato,
      body: "Our team published `queue-tools` under Apache-2.0 today. Release notes: [example.com/queue-tools](https://example.com/queue-tools)",
      tags: ["release"],
      hours: 40,
    },
  ];
  for (const root of roots) {
    const id = randomUUID();
    await sql(
      `insert into community_posts (id, thread_id, parent_id, author_id, body, tags, pinned_at, pinned_by, last_activity_at, created_at, updated_at)
       values ($1, $1, null, $2, $3, $4, $5, $6, $7, $7, $7)`,
      [id, root.author, root.body, JSON.stringify(root.tags), root.pinned ? at(root.hours) : null, root.pinned ? sato : null, at(root.hours)],
    );
    if (!root.tags.includes("question")) continue;
    await sql(
      `insert into community_posts (id, thread_id, parent_id, reply_to_id, author_id, body, last_activity_at, created_at, updated_at)
       values ($1, $2, $2, $2, $3, $4, $5, $5, $5)`,
      [randomUUID(), id, sato, "Welcome, @tanaka! Start with the license list in this portal, then add a scan to CI.", at(root.hours + 2)],
    );
    if (takahashi) {
      await sql(
        `insert into community_posts (id, thread_id, parent_id, reply_to_id, author_id, body, last_activity_at, created_at, updated_at)
         values ($1, $2, $2, $2, $3, $4, $5, $5, $5)`,
        [randomUUID(), id, takahashi, "If a dependency has a copyleft license, please ask us before release.", at(root.hours + 5)],
      );
    }
    await sql("update community_posts set last_activity_at = $1 where id = $2", [at(root.hours + 5), id]);
    await sql("insert into community_reactions (post_id, user_id, kind, created_at) values ($1, $2, 'thanks', $3)", [id, sato, at(root.hours + 1)]);
  }
}

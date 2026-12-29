// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
/**
 * Browser-only community timeline for the static demo. It mirrors the server
 * rules in src/server/community.ts: same limits, same visibility, same views.
 */
import { mentionHandles, plainText } from "../shared/community-markdown";
import type { Capability } from "../shared/capabilities";
import type { DemoActor } from "./store";
import { INITIAL_DEMO_USERS, type DemoUser } from "./seed";

export const DEMO_COMMUNITY_TAGS = ["question", "introduction", "event", "release", "help"] as const;
export const DEMO_COMMUNITY_REACTIONS = ["like", "thanks", "celebrate", "idea"] as const;

export type DemoCommunityPost = {
  id: string;
  threadId: string;
  parentId: string | null;
  replyToId: string | null;
  authorId: string;
  body: string;
  tags: string[];
  pinned: boolean;
  locked: boolean;
  hidden: boolean;
  deleted: boolean;
  editedAt: string | null;
  lastActivityAt: string;
  createdAt: string;
};

export type DemoCommunityState = {
  posts: DemoCommunityPost[];
  reactions: { postId: string; userId: string; kind: string }[];
  threadState: { userId: string; threadId: string; lastReadAt: string | null; muted: boolean }[];
  reports: { postId: string; reporterId: string; reason: string; at: string }[];
  notices: { userId?: string; capability?: Capability; title: string; body: string; href: string; at: string }[];
  audit: { actorId: string; postId: string; action: string; at: string }[];
};

type Person = { id: string; name: string; handle: string };
type Reaction = "like" | "thanks" | "celebrate" | "idea";

export type DemoPostView = {
  id: string;
  threadId: string;
  isRoot: boolean;
  author: Person;
  body: string;
  tags: string[];
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  hidden: boolean;
  mine: boolean;
  canEdit: boolean;
  canDelete: boolean;
  replyTo: { id: string; name: string } | null;
  reactions: { kind: Reaction; count: number; mine: boolean }[];
  reportCount: number;
};

export type DemoThreadSummary = DemoPostView & {
  replyCount: number;
  lastActivityAt: string;
  pinned: boolean;
  locked: boolean;
  unread: boolean;
  muted: boolean;
  participants: Person[];
};

const PAGE_SIZE = 15;
const U = Object.fromEntries(INITIAL_DEMO_USERS.map((user) => [user.email.split("@")[0], user.id])) as Record<string, string>;

export function createInitialCommunity(): DemoCommunityState {
  const base = Date.now() - 3 * 86_400_000;
  const at = (hours: number) => new Date(base + hours * 3_600_000).toISOString();
  const post = (p: Partial<DemoCommunityPost> & { id: string; authorId: string; body: string; hours: number; lastHours?: number }): DemoCommunityPost => ({
    threadId: p.threadId ?? p.id,
    parentId: p.parentId ?? null,
    replyToId: p.replyToId ?? null,
    tags: p.tags ?? [],
    pinned: p.pinned ?? false,
    locked: p.locked ?? false,
    hidden: false,
    deleted: false,
    editedAt: null,
    createdAt: at(p.hours),
    lastActivityAt: at(p.lastHours ?? p.hours),
    id: p.id,
    authorId: p.authorId,
    body: p.body,
  });
  return {
    posts: [
      post({
        id: "cm-1",
        authorId: U.sato,
        body: "**Welcome to the community timeline!**\nSay hello, ask questions, or share a release. Mention someone with @handle, for example @tanaka.",
        tags: ["introduction"],
        hours: 0,
        pinned: true,
      }),
      post({
        id: "cm-2",
        authorId: U.tanaka,
        body: "Hello! I work on internal tooling. Which license checker does the OSPO recommend for a small Node.js service?\n\n- license scan in CI\n- SBOM output",
        tags: ["introduction", "question"],
        hours: 20,
        lastHours: 25,
      }),
      post({ id: "cm-2r1", threadId: "cm-2", parentId: "cm-2", replyToId: "cm-2", authorId: U.sato, body: "Welcome, @tanaka! Start with the license list in this portal, then add a scan to CI.", hours: 22 }),
      post({
        id: "cm-2r2",
        threadId: "cm-2",
        parentId: "cm-2",
        replyToId: "cm-2",
        authorId: U.takahashi,
        body: "If a dependency has a copyleft license, please ask us before release.",
        hours: 25,
      }),
      post({
        id: "cm-3",
        authorId: U.suzuki,
        body: "Our team published `queue-tools` under Apache-2.0 today. Release notes: [example.com/queue-tools](https://example.com/queue-tools)",
        tags: ["release"],
        hours: 40,
        lastHours: 44,
      }),
      post({ id: "cm-3r1", threadId: "cm-3", parentId: "cm-3", replyToId: "cm-3", authorId: U.tanaka, body: "Congrats! 🎉 We will try it in our pipeline.", hours: 44 }),
      post({
        id: "cm-4",
        authorId: U.takahashi,
        body: "Lightning talks at the internal OSS meetup next month: who wants to present a short contribution story? #event",
        tags: ["event"],
        hours: 50,
      }),
    ],
    reactions: [
      { postId: "cm-2", userId: U.sato, kind: "thanks" },
      { postId: "cm-3", userId: U.tanaka, kind: "celebrate" },
      { postId: "cm-3", userId: U.sato, kind: "celebrate" },
    ],
    threadState: [],
    reports: [],
    notices: [],
    audit: [],
  };
}

function fail(message: string): never {
  throw new Error(message);
}

function isModerator(actor: DemoActor): boolean {
  return actor.capabilities.has("community.moderate");
}

function need(actor: DemoActor, capability: Capability, message: string): void {
  if (!actor.capabilities.has(capability)) fail(message);
}

function handleOf(user: DemoUser): string {
  return user.email.split("@")[0].toLowerCase();
}

function person(users: DemoUser[], id: string): Person {
  const user = users.find((item) => item.id === id);
  return user ? { id, name: user.name, handle: handleOf(user) } : { id, name: "?", handle: "" };
}

function people(users: DemoUser[]): Person[] {
  return users.map((user) => ({ id: user.id, name: user.name, handle: handleOf(user) })).sort((a, b) => a.name.localeCompare(b.name));
}

function stateOf(c: DemoCommunityState, userId: string, threadId: string) {
  return c.threadState.find((item) => item.userId === userId && item.threadId === threadId);
}

function cleanBody(input: unknown): string {
  const body = String(input ?? "").replace(/\r\n?/g, "\n").trim();
  if (!body) fail("本文を入力してください");
  if (body.length > 2000) fail("本文は2000文字までです");
  return body;
}

function cleanTags(input: unknown): string[] {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) fail("タグの指定が不正です");
  const tags = [...new Set((input as unknown[]).map(String))];
  if (tags.some((tag) => !(DEMO_COMMUNITY_TAGS as readonly string[]).includes(tag))) fail("タグの指定が不正です");
  if (tags.length > 3) fail("タグは3つまでです");
  return tags;
}

function view(c: DemoCommunityState, users: DemoUser[], actor: DemoActor, post: DemoCommunityPost): DemoPostView {
  const moderator = isModerator(actor);
  const mine = post.authorId === actor.id;
  const redact = post.deleted || (post.hidden && !moderator);
  const replyToPost = post.replyToId && post.replyToId !== post.threadId ? c.posts.find((item) => item.id === post.replyToId) : undefined;
  return {
    id: post.id,
    threadId: post.threadId,
    isRoot: post.parentId === null,
    author: person(users, post.authorId),
    body: redact ? "" : post.body,
    tags: post.tags,
    createdAt: post.createdAt,
    editedAt: post.editedAt,
    deleted: post.deleted,
    hidden: post.hidden,
    mine,
    canEdit: mine && !post.deleted && !post.hidden,
    canDelete: (mine || moderator) && !post.deleted,
    replyTo: replyToPost ? { id: replyToPost.id, name: person(users, replyToPost.authorId).name } : null,
    reactions: redact
      ? []
      : DEMO_COMMUNITY_REACTIONS.map((kind) => {
          const list = c.reactions.filter((item) => item.postId === post.id && item.kind === kind);
          return { kind, count: list.length, mine: list.some((item) => item.userId === actor.id) };
        }),
    reportCount: actor.capabilities.has("community.reports.read") ? c.reports.filter((item) => item.postId === post.id).length : 0,
  };
}

function repliesOf(c: DemoCommunityState, threadId: string, moderator: boolean): DemoCommunityPost[] {
  return c.posts
    .filter((post) => post.threadId === threadId && post.parentId !== null && (moderator || !post.hidden))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function summary(c: DemoCommunityState, users: DemoUser[], actor: DemoActor, root: DemoCommunityPost): DemoThreadSummary {
  const moderator = isModerator(actor);
  const replies = repliesOf(c, root.id, moderator);
  const state = stateOf(c, actor.id, root.id);
  const others = [
    ...(root.authorId !== actor.id && !root.deleted ? [root.createdAt] : []),
    ...replies.filter((reply) => reply.authorId !== actor.id && !reply.deleted).map((reply) => reply.createdAt),
  ].sort();
  const latest = others[others.length - 1];
  const participants: Person[] = [];
  for (const reply of replies) {
    if (reply.deleted || reply.authorId === root.authorId || participants.some((p) => p.id === reply.authorId)) continue;
    participants.push(person(users, reply.authorId));
  }
  return {
    ...view(c, users, actor, root),
    replyCount: replies.filter((reply) => !reply.deleted).length,
    lastActivityAt: root.lastActivityAt,
    pinned: root.pinned,
    locked: root.locked,
    unread: Boolean(latest) && (!state?.lastReadAt || latest > (state.lastReadAt ?? "")),
    muted: Boolean(state?.muted),
    participants: participants.slice(0, 4),
  };
}

export function demoCommunityUnread(c: DemoCommunityState, actor: DemoActor): number {
  const moderator = isModerator(actor);
  const threads = new Set<string>();
  for (const post of c.posts) {
    if (post.authorId === actor.id || post.deleted || post.hidden) continue;
    const root = c.posts.find((item) => item.id === post.threadId);
    if (!root || root.deleted || (root.hidden && !moderator)) continue;
    const involved =
      c.posts.some((item) => item.threadId === root.id && item.authorId === actor.id) || Boolean(stateOf(c, actor.id, root.id));
    if (!involved) continue;
    const state = stateOf(c, actor.id, root.id);
    if (!state?.lastReadAt || post.createdAt > state.lastReadAt) threads.add(root.id);
  }
  return threads.size;
}

export function demoListCommunity(
  c: DemoCommunityState,
  users: DemoUser[],
  actor: DemoActor,
  query: { tag?: string; q?: string; page?: number } = {},
) {
  const moderator = isModerator(actor);
  const q = (query.q ?? "").trim().toLowerCase().slice(0, 100);
  let roots = c.posts.filter((post) => post.parentId === null);
  if (!moderator) roots = roots.filter((post) => !post.hidden);
  roots = roots.filter(
    (post) => !post.deleted || c.posts.some((reply) => reply.threadId === post.id && reply.parentId !== null && !reply.deleted),
  );
  if (query.tag && (DEMO_COMMUNITY_TAGS as readonly string[]).includes(query.tag)) roots = roots.filter((post) => post.tags.includes(query.tag!));
  if (q) {
    roots = roots.filter((post) => {
      const hit = (p: DemoCommunityPost) => p.body.toLowerCase().includes(q) || person(users, p.authorId).name.toLowerCase().includes(q);
      return (
        hit(post) ||
        c.posts.some((reply) => reply.threadId === post.id && reply.parentId !== null && !reply.deleted && !reply.hidden && hit(reply))
      );
    });
  }
  roots.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.lastActivityAt.localeCompare(a.lastActivityAt));
  const page = Math.max(1, Math.floor(query.page ?? 1) || 1);
  const items = roots.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((root) => summary(c, users, actor, root));
  return {
    items,
    page,
    pageSize: PAGE_SIZE,
    total: roots.length,
    pages: Math.max(1, Math.ceil(roots.length / PAGE_SIZE)),
    unreadThreads: demoCommunityUnread(c, actor),
    moderator,
    people: people(users),
  };
}

function markRead(c: DemoCommunityState, userId: string, threadId: string): DemoCommunityState {
  const now = new Date().toISOString();
  const existing = stateOf(c, userId, threadId);
  const threadState = existing
    ? c.threadState.map((item) => (item === existing ? { ...item, lastReadAt: now } : item))
    : [...c.threadState, { userId, threadId, lastReadAt: now, muted: false }];
  return { ...c, threadState };
}

export function demoGetThread(c: DemoCommunityState, users: DemoUser[], actor: DemoActor, id: string, mark = true) {
  const moderator = isModerator(actor);
  let root = c.posts.find((post) => post.id === id);
  if (root && root.parentId !== null) root = c.posts.find((post) => post.id === root!.threadId);
  if (!root || (root.hidden && !moderator)) fail("投稿が見つかりません");
  const allReplies = c.posts.filter((post) => post.threadId === root!.id && post.parentId !== null).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (root.deleted && allReplies.every((reply) => reply.deleted) && !moderator) fail("投稿が見つかりません");
  const replies = allReplies.map((reply) => view(c, users, actor, reply));
  const next = mark ? markRead(c, actor.id, root.id) : c;
  const base = summary(next, users, actor, root);
  return {
    state: next,
    thread: {
      root: { ...base, unread: false, replyCount: replies.filter((reply) => !reply.deleted && !reply.hidden).length },
      replies,
    },
  };
}

function excerpt(body: string): string {
  const text = plainText(body);
  return text.length > 80 ? text.slice(0, 80) + "…" : text;
}

function notify(
  c: DemoCommunityState,
  users: DemoUser[],
  actor: DemoActor,
  threadId: string,
  recipients: { id: string; kind: "mention" | "reply" }[],
  body: string,
): DemoCommunityState {
  const seen = new Map<string, "mention" | "reply">();
  for (const recipient of recipients) {
    if (recipient.id === actor.id) continue;
    if (seen.get(recipient.id) === "mention") continue;
    seen.set(recipient.id, recipient.kind);
  }
  const since = Date.now() - 30 * 60_000;
  let notices = [...c.notices];
  for (const [userId, kind] of seen) {
    if (stateOf(c, userId, threadId)?.muted) continue;
    const title = kind === "mention" ? "コミュニティであなたが呼ばれました" : "コミュニティに返信がありました";
    const href = "/community/" + threadId;
    const text = actor.name + ": " + excerpt(body);
    const index = notices.findIndex((item) => item.userId === userId && item.href === href && new Date(item.at).getTime() >= since);
    if (index >= 0) notices[index] = { ...notices[index], title, body: text, at: new Date().toISOString() };
    else notices = [{ userId, title, body: text, href, at: new Date().toISOString() }, ...notices];
  }
  void users;
  return { ...c, notices };
}

function mentions(users: DemoUser[], body: string, actor: DemoActor) {
  const handles = mentionHandles(body).slice(0, 10);
  return users.filter((user) => handles.includes(handleOf(user)) && user.id !== actor.id);
}

function newId(): string {
  return "cm-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export function demoCreatePost(c: DemoCommunityState, users: DemoUser[], actor: DemoActor, bodyInput: unknown, tagsInput: unknown) {
  need(actor, "community.post", "コミュニティに投稿する権限がありません");
  const body = cleanBody(bodyInput);
  const tags = cleanTags(tagsInput);
  const since = Date.now() - 600_000;
  if (c.posts.filter((p) => p.authorId === actor.id && p.parentId === null && new Date(p.createdAt).getTime() >= since).length >= 5) {
    fail("投稿が多すぎます。しばらく待ってからもう一度お試しください");
  }
  const id = newId();
  const now = new Date().toISOString();
  let next: DemoCommunityState = {
    ...c,
    posts: [
      ...c.posts,
      {
        id,
        threadId: id,
        parentId: null,
        replyToId: null,
        authorId: actor.id,
        body,
        tags,
        pinned: false,
        locked: false,
        hidden: false,
        deleted: false,
        editedAt: null,
        createdAt: now,
        lastActivityAt: now,
      },
    ],
  };
  next = markRead(next, actor.id, id);
  next = notify(next, users, actor, id, mentions(users, body, actor).map((user) => ({ id: user.id, kind: "mention" as const })), body);
  return { state: next, threadId: id };
}

export function demoReply(c: DemoCommunityState, users: DemoUser[], actor: DemoActor, threadId: string, bodyInput: unknown, replyToId: string | null) {
  need(actor, "community.post", "コミュニティに投稿する権限がありません");
  const body = cleanBody(bodyInput);
  const root = c.posts.find((post) => post.id === threadId && post.parentId === null);
  if (!root || root.deleted || (root.hidden && !isModerator(actor))) fail("投稿が見つかりません");
  if (root.locked) fail("このスレッドは閉じられているため、返信できません");
  const replyTo = replyToId && replyToId !== root.id ? c.posts.find((post) => post.id === replyToId && post.threadId === root.id) : undefined;
  if (replyToId && replyToId !== root.id && !replyTo) fail("返信先が不正です");
  const since = Date.now() - 600_000;
  if (c.posts.filter((p) => p.authorId === actor.id && p.parentId !== null && new Date(p.createdAt).getTime() >= since).length >= 20) {
    fail("投稿が多すぎます。しばらく待ってからもう一度お試しください");
  }
  const now = new Date().toISOString();
  const id = newId();
  let next: DemoCommunityState = {
    ...c,
    posts: [
      ...c.posts.map((post) => (post.id === root.id ? { ...post, lastActivityAt: now } : post)),
      {
        id,
        threadId: root.id,
        parentId: root.id,
        replyToId: replyTo?.id ?? root.id,
        authorId: actor.id,
        body,
        tags: [],
        pinned: false,
        locked: false,
        hidden: false,
        deleted: false,
        editedAt: null,
        createdAt: now,
        lastActivityAt: now,
      },
    ],
  };
  next = markRead(next, actor.id, root.id);
  const recipients: { id: string; kind: "mention" | "reply" }[] = [];
  if (!root.hidden) recipients.push({ id: root.authorId, kind: "reply" });
  if (replyTo && !replyTo.deleted) recipients.push({ id: replyTo.authorId, kind: "reply" });
  for (const user of mentions(users, body, actor)) recipients.push({ id: user.id, kind: "mention" });
  next = notify(next, users, actor, root.id, recipients, body);
  return { state: next, id };
}

function findPost(c: DemoCommunityState, id: string): DemoCommunityPost {
  const post = c.posts.find((item) => item.id === id);
  if (!post) fail("投稿が見つかりません");
  return post;
}

export function demoEdit(c: DemoCommunityState, users: DemoUser[], actor: DemoActor, postId: string, bodyInput: unknown, tagsInput: unknown) {
  need(actor, "community.post", "コミュニティに投稿する権限がありません");
  const post = findPost(c, postId);
  if (post.authorId !== actor.id) fail("編集できるのは自分の投稿だけです");
  if (post.deleted || post.hidden) fail("投稿が見つかりません");
  const root = c.posts.find((item) => item.id === post.threadId)!;
  if (root.locked && !isModerator(actor)) fail("このスレッドは閉じられているため、編集できません");
  const body = cleanBody(bodyInput);
  const tags = post.parentId === null && tagsInput !== undefined ? cleanTags(tagsInput) : post.tags;
  const before = new Set(mentionHandles(post.body));
  let next: DemoCommunityState = {
    ...c,
    posts: c.posts.map((item) => (item.id === post.id ? { ...item, body, tags, editedAt: new Date().toISOString() } : item)),
    audit: [...c.audit, { actorId: actor.id, postId, action: "edit", at: new Date().toISOString() }],
  };
  const fresh = mentions(users, body, actor).filter((user) => !before.has(handleOf(user)));
  next = notify(next, users, actor, post.threadId, fresh.map((user) => ({ id: user.id, kind: "mention" as const })), body);
  return next;
}

export function demoDelete(c: DemoCommunityState, actor: DemoActor, postId: string) {
  const post = findPost(c, postId);
  if (post.authorId !== actor.id && !isModerator(actor)) fail("削除できるのは自分の投稿だけです");
  return {
    ...c,
    posts: c.posts.map((item) => (item.id === post.id ? { ...item, deleted: true } : item)),
    audit: [...c.audit, { actorId: actor.id, postId, action: post.authorId === actor.id ? "delete" : "moderator_delete", at: new Date().toISOString() }],
  };
}

export function demoReact(c: DemoCommunityState, actor: DemoActor, postId: string, kind: string) {
  need(actor, "community.react", "リアクションを付ける権限がありません");
  if (!(DEMO_COMMUNITY_REACTIONS as readonly string[]).includes(kind)) fail("リアクションの種類が不正です");
  const post = findPost(c, postId);
  if (post.deleted || post.hidden) fail("投稿が見つかりません");
  const exists = c.reactions.some((item) => item.postId === postId && item.userId === actor.id && item.kind === kind);
  return {
    ...c,
    reactions: exists
      ? c.reactions.filter((item) => !(item.postId === postId && item.userId === actor.id && item.kind === kind))
      : [...c.reactions, { postId, userId: actor.id, kind }],
  };
}

export function demoMute(c: DemoCommunityState, actor: DemoActor, threadId: string, muted: boolean) {
  const root = c.posts.find((post) => post.id === threadId && post.parentId === null);
  if (!root) fail("投稿が見つかりません");
  const existing = stateOf(c, actor.id, threadId);
  return {
    ...c,
    threadState: existing
      ? c.threadState.map((item) => (item === existing ? { ...item, muted } : item))
      : [...c.threadState, { userId: actor.id, threadId, lastReadAt: null, muted }],
  };
}

export function demoModerate(c: DemoCommunityState, actor: DemoActor, postId: string, action: string) {
  need(actor, "community.moderate", "コミュニティの投稿を管理する権限がありません");
  if (!["pin", "unpin", "hide", "restore", "lock", "unlock"].includes(action)) fail("操作が不正です");
  const post = findPost(c, postId);
  if (["pin", "unpin", "lock", "unlock"].includes(action) && post.parentId !== null) fail("固定とロックはスレッドの最初の投稿にだけできます");
  return {
    ...c,
    posts: c.posts.map((item) => {
      if (item.id !== post.id) return item;
      if (action === "pin") return { ...item, pinned: true };
      if (action === "unpin") return { ...item, pinned: false };
      if (action === "hide") return { ...item, hidden: true };
      if (action === "restore") return { ...item, hidden: false };
      if (action === "lock") return { ...item, locked: true };
      return { ...item, locked: false };
    }),
    audit: [...c.audit, { actorId: actor.id, postId, action: "moderate_" + action, at: new Date().toISOString() }],
  };
}

export function demoReport(c: DemoCommunityState, users: DemoUser[], actor: DemoActor, postId: string, reasonInput: unknown) {
  need(actor, "community.report", "コミュニティの投稿を報告する権限がありません");
  const post = findPost(c, postId);
  if (post.deleted || post.hidden) fail("投稿が見つかりません");
  if (post.authorId === actor.id) fail("自分の投稿は報告できません");
  const reason = String(reasonInput ?? "").trim();
  if (!reason) fail("報告の理由を入力してください");
  if (reason.length > 500) fail("理由が長すぎます");
  if (c.reports.some((item) => item.postId === postId && item.reporterId === actor.id)) fail("この投稿はすでに報告しています");
  const now = new Date().toISOString();
  void users;
  return {
    ...c,
    reports: [...c.reports, { postId, reporterId: actor.id, reason, at: now }],
    notices: [
      { capability: "community.reports.read" as const, title: "コミュニティの投稿が報告されました", body: excerpt(post.body), href: "/tickets", at: now },
      ...c.notices,
    ],
    audit: [...c.audit, { actorId: actor.id, postId, action: "report", at: now }],
  };
}

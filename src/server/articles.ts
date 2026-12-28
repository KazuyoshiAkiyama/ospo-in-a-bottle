// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { appendAudit } from "./audit";
import { asIso, sql, withTransaction, type Queryable } from "./db";
import { AppError } from "./errors";
import { featureEnabled } from "./features";
import { renderMarkdown } from "./markdown";
import type { Actor } from "./types";
import { sanitizeDisplayName } from "./users";
import { hasRole } from "./workflow";
import { safeNotify } from "../plugins";

export type ArticleKind = "blog" | "library";
export type LibraryCategory = "case-study" | "licenses" | "guides";
export type ArticleLanguage = "ja" | "en";
export type ArticleStatus = "draft" | "published";
export type ReviewState = "none" | "requested" | "returned";

export const LIBRARY_CATEGORIES: LibraryCategory[] = ["case-study", "licenses", "guides"];

export type ArticleSummary = {
  id: string;
  kind: ArticleKind;
  category: string;
  language: ArticleLanguage;
  title: string;
  slug: string;
  summary: string;
  tags: string[];
  authorId: string;
  authorName: string;
  status: ArticleStatus;
  reviewState: ReviewState;
  reviewNote: string;
  example: boolean;
  version: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ArticleDetail = ArticleSummary & {
  bodyMd: string;
  bodyHtml: string;
  canEdit: boolean;
  canPublish: boolean;
};

export type ArticleInput = {
  kind?: string;
  category?: string;
  language?: string;
  title?: string;
  slug?: string;
  summary?: string;
  tags?: string[] | string;
  bodyMd?: string;
};

type ArticleRow = {
  id: string;
  kind: ArticleKind;
  category: string;
  language: ArticleLanguage;
  title: string;
  slug: string;
  summary: string;
  tags: unknown;
  body_md: string;
  author_id: string;
  author_name: string | null;
  status: ArticleStatus;
  review_state: ReviewState;
  review_note: string;
  example: unknown;
  version: number;
  published_at: unknown;
  created_at: unknown;
  updated_at: unknown;
};

const SELECT = `select a.id, a.kind, a.category, a.language, a.title, a.slug, a.summary, a.tags, a.body_md,
  a.author_id, u.name as author_name, a.status, a.review_state, a.review_note, a.example, a.version,
  a.published_at, a.created_at, a.updated_at
  from articles a left join users u on u.id = a.author_id`;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isArticleEditor(actor: Actor): boolean {
  return hasRole(actor, "ospo") || hasRole(actor, "admin");
}

export function kindEnabled(kind: ArticleKind): boolean {
  return featureEnabled(kind);
}

/** Throws 404 when the feature behind this kind is switched off. */
export function assertKindEnabled(kind: ArticleKind): void {
  if (!kindEnabled(kind)) throw new AppError("見つかりません", 404, "not_found");
}

export function assertAnyContentEnabled(): void {
  if (!kindEnabled("blog") && !kindEnabled("library")) throw new AppError("見つかりません", 404, "not_found");
}

function parseTags(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function truthy(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "t" || value === "true";
}

function isoOrNull(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  return asIso(value);
}

function summaryOf(row: ArticleRow): ArticleSummary {
  return {
    id: row.id,
    kind: row.kind,
    category: row.category,
    language: row.language,
    title: row.title,
    slug: row.slug,
    summary: row.summary,
    tags: parseTags(row.tags),
    authorId: row.author_id,
    authorName: row.author_name ? sanitizeDisplayName(row.author_name) : "",
    status: row.status,
    reviewState: row.review_state,
    reviewNote: row.review_note,
    example: truthy(row.example),
    version: Number(row.version),
    publishedAt: isoOrNull(row.published_at),
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

function canSee(actor: Actor, row: ArticleRow): boolean {
  if (row.status === "published") return true;
  return row.author_id === actor.id || isArticleEditor(actor);
}

function canEditRow(actor: Actor, row: ArticleRow): boolean {
  if (isArticleEditor(actor)) return true;
  return row.author_id === actor.id && row.status === "draft";
}

function detailOf(actor: Actor, row: ArticleRow): ArticleDetail {
  return {
    ...summaryOf(row),
    bodyMd: row.body_md,
    bodyHtml: renderMarkdown(row.body_md),
    canEdit: canEditRow(actor, row),
    canPublish: isArticleEditor(actor),
  };
}

function cleanKind(value: string | undefined): ArticleKind {
  if (value === "blog" || value === "library") return value;
  throw new AppError("記事の種類が不正です", 400, "validation");
}

function cleanCategory(kind: ArticleKind, value: string | undefined): string {
  if (kind === "blog") return "";
  const category = (value ?? "").trim() || "guides";
  if (!(LIBRARY_CATEGORIES as string[]).includes(category)) throw new AppError("カテゴリが不正です", 400, "validation");
  return category;
}

function cleanLanguage(value: string | undefined, fallback: ArticleLanguage): ArticleLanguage {
  if (value === undefined || value === "") return fallback;
  if (value === "ja" || value === "en") return value;
  throw new AppError("言語が不正です", 400, "validation");
}

function cleanTitle(value: string | undefined): string {
  const title = (value ?? "").trim();
  if (!title) throw new AppError("タイトルを入力してください", 400, "validation");
  if (title.length > 160) throw new AppError("タイトルが長すぎます", 400, "validation");
  return title;
}

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

function cleanSlug(value: string | undefined, title: string): string {
  const raw = (value ?? "").trim().toLowerCase();
  const slug = raw ? slugify(raw) : slugify(title);
  if (!slug) return `article-${randomUUID().slice(0, 8)}`;
  if (!SLUG_RE.test(slug)) throw new AppError("スラッグは英小文字・数字・ハイフンで入力してください", 400, "validation");
  return slug;
}

function cleanTags(value: string[] | string | undefined): string[] {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[,、]/) : [];
  const tags: string[] = [];
  for (const item of list) {
    const tag = String(item).trim().replace(/^#/, "").slice(0, 40);
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  if (tags.length > 12) throw new AppError("タグが多すぎます", 400, "validation");
  return tags;
}

function cleanBody(value: string | undefined): string {
  const body = (value ?? "").replace(/\r\n/g, "\n");
  if (body.length > 100_000) throw new AppError("本文が長すぎます", 400, "validation");
  return body;
}

function cleanSummary(value: string | undefined): string {
  const summary = (value ?? "").trim();
  if (summary.length > 400) throw new AppError("要約が長すぎます", 400, "validation");
  return summary;
}

async function uniqueSlug(tx: Queryable, kind: ArticleKind, wanted: string, explicit: boolean, exceptId?: string): Promise<string> {
  let slug = wanted;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const rows = await tx.query<{ id: string }>("select id from articles where kind = $1 and slug = $2", [kind, slug]);
    if (!rows[0] || rows[0].id === exceptId) return slug;
    if (explicit) throw new AppError("このスラッグはすでに使われています", 409, "slug_taken");
    slug = `${wanted}-${attempt + 2}`;
  }
  return `${wanted}-${randomUUID().slice(0, 6)}`;
}

async function rowById(id: string, tx?: Queryable): Promise<ArticleRow> {
  if (!UUID_RE.test(id)) throw new AppError("記事が見つかりません", 404, "not_found");
  const q = tx ? <T,>(text: string, params: unknown[]) => tx.query<T>(text, params) : sql;
  const rows = await q<ArticleRow>(`${SELECT} where a.id = $1`, [id]);
  const row = rows[0];
  if (!row) throw new AppError("記事が見つかりません", 404, "not_found");
  assertKindEnabled(row.kind);
  return row;
}

export type ArticleFilter = {
  kind?: ArticleKind;
  q?: string;
  category?: string;
  tag?: string;
  language?: string;
  /** "mine" lists the actor's own articles including drafts; "drafts" lists drafts the actor may see. */
  scope?: "published" | "mine" | "drafts" | "all";
  limit?: number;
};

export async function listArticles(actor: Actor, filter: ArticleFilter = {}): Promise<ArticleSummary[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (clause: (mark: string) => string, value: unknown) => {
    params.push(value);
    where.push(clause(`$${params.length}`));
  };
  const kinds = (["blog", "library"] as ArticleKind[]).filter(kindEnabled);
  if (filter.kind) {
    assertKindEnabled(filter.kind);
    add((m) => `a.kind = ${m}`, filter.kind);
  } else {
    if (kinds.length === 0) return [];
    where.push(`a.kind in (${kinds.map((k) => `'${k}'`).join(", ")})`);
  }
  const editor = isArticleEditor(actor);
  const scope = filter.scope ?? "published";
  if (scope === "published") {
    where.push("a.status = 'published'");
  } else if (scope === "mine") {
    add((m) => `a.author_id = ${m}`, actor.id);
  } else if (scope === "drafts") {
    where.push("a.status = 'draft'");
    if (!editor) add((m) => `a.author_id = ${m}`, actor.id);
  } else if (!editor) {
    add((m) => `(a.status = 'published' or a.author_id = ${m})`, actor.id);
  }
  if (filter.category) add((m) => `a.category = ${m}`, filter.category);
  if (filter.language === "ja" || filter.language === "en") add((m) => `a.language = ${m}`, filter.language);
  if (filter.tag) add((m) => `exists (select 1 from json_each(a.tags) where json_each.value = ${m})`, filter.tag);
  const keyword = filter.q?.trim();
  if (keyword) {
    add(
      (m) => `(a.title like ${m} escape '\\' or a.summary like ${m} escape '\\' or a.body_md like ${m} escape '\\' or a.tags like ${m} escape '\\')`,
      `%${keyword.replace(/[\\%_]/g, (char) => `\\${char}`)}%`,
    );
  }
  const limit = Math.min(Math.max(Number(filter.limit ?? 200) || 200, 1), 500);
  const rows = await sql<ArticleRow>(
    `${SELECT} ${where.length ? `where ${where.join(" and ")}` : ""}
     order by coalesce(a.published_at, a.updated_at) desc, a.updated_at desc limit ${limit}`,
    params,
  );
  return rows.map(summaryOf);
}

export async function listArticleTags(actor: Actor, kind: ArticleKind): Promise<{ tag: string; count: number }[]> {
  const items = await listArticles(actor, { kind, limit: 500 });
  const counts = new Map<string, number>();
  for (const item of items) for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export async function getArticle(actor: Actor, id: string): Promise<ArticleDetail> {
  const row = await rowById(id);
  if (!canSee(actor, row)) throw new AppError("記事が見つかりません", 404, "not_found");
  return detailOf(actor, row);
}

export async function getArticleBySlug(actor: Actor, kind: ArticleKind, slug: string): Promise<ArticleDetail> {
  assertKindEnabled(kind);
  const rows = await sql<ArticleRow>(`${SELECT} where a.kind = $1 and a.slug = $2`, [kind, slug]);
  const row = rows[0];
  if (!row || !canSee(actor, row)) throw new AppError("記事が見つかりません", 404, "not_found");
  return detailOf(actor, row);
}

/** Drafts waiting for OSPO to publish, for the home inbox. */
export async function listPublicationRequests(actor: Actor): Promise<ArticleSummary[]> {
  if (!isArticleEditor(actor)) return [];
  const kinds = (["blog", "library"] as ArticleKind[]).filter(kindEnabled);
  if (kinds.length === 0) return [];
  const rows = await sql<ArticleRow>(
    `${SELECT} where a.status = 'draft' and a.review_state = 'requested'
       and a.kind in (${kinds.map((k) => `'${k}'`).join(", ")})
     order by a.updated_at asc limit 50`,
  );
  return rows.map(summaryOf);
}

export async function createArticleDraft(input: { actor: Actor; article: ArticleInput & { example?: boolean } }): Promise<ArticleDetail> {
  const kind = cleanKind(input.article.kind);
  assertKindEnabled(kind);
  const title = cleanTitle(input.article.title);
  const category = cleanCategory(kind, input.article.category);
  const language = cleanLanguage(input.article.language, "ja");
  const explicitSlug = Boolean((input.article.slug ?? "").trim());
  const wanted = cleanSlug(input.article.slug, title);
  const tags = cleanTags(input.article.tags);
  const body = cleanBody(input.article.bodyMd);
  const summary = cleanSummary(input.article.summary);
  const id = randomUUID();
  await withTransaction(async (tx) => {
    const slug = await uniqueSlug(tx, kind, wanted, explicitSlug);
    await tx.query(
      `insert into articles (id, kind, category, language, title, slug, summary, tags, body_md, author_id, status, example)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'draft', $11)`,
      [id, kind, category, language, title, slug, summary, JSON.stringify(tags), body, input.actor.id, input.article.example ? 1 : 0],
    );
    await appendAudit(tx, {
      entityType: "article",
      entityId: id,
      actorUserId: input.actor.id,
      viewerSub: input.actor.viewerSub,
      action: "create_draft",
      toStatus: "draft",
      payload: { kind, slug },
    });
  });
  return getArticle(input.actor, id);
}

export async function updateArticle(input: {
  actor: Actor;
  id: string;
  version: number;
  article: ArticleInput;
}): Promise<ArticleDetail> {
  await withTransaction(async (tx) => {
    const row = await rowById(input.id, tx);
    if (!canEditRow(input.actor, row)) throw new AppError("この記事を編集する権限がありません", 403, "forbidden");
    if (!Number.isInteger(input.version) || input.version !== Number(row.version)) {
      throw new AppError("ほかの人が先に保存しました。再読み込みしてから編集してください", 409, "version_conflict");
    }
    const a = input.article;
    const title = a.title === undefined ? row.title : cleanTitle(a.title);
    const category = a.category === undefined ? row.category : cleanCategory(row.kind, a.category);
    const language = a.language === undefined ? row.language : cleanLanguage(a.language, row.language);
    const tags = a.tags === undefined ? parseTags(row.tags) : cleanTags(a.tags);
    const body = a.bodyMd === undefined ? row.body_md : cleanBody(a.bodyMd);
    const summary = a.summary === undefined ? row.summary : cleanSummary(a.summary);
    let slug = row.slug;
    if (a.slug !== undefined && a.slug.trim() && a.slug.trim().toLowerCase() !== row.slug) {
      if (row.status === "published" && !isArticleEditor(input.actor)) {
        throw new AppError("公開済みのスラッグは変更できません", 403, "forbidden");
      }
      slug = await uniqueSlug(tx, row.kind, cleanSlug(a.slug, title), true, row.id);
    }
    const updated = await tx.query<{ id: string }>(
      `update articles set title = $2, slug = $3, category = $4, language = $5, summary = $6, tags = $7, body_md = $8,
         version = version + 1, updated_at = now()
       where id = $1 and version = $9 returning id`,
      [row.id, title, slug, category, language, summary, JSON.stringify(tags), body, input.version],
    );
    if (!updated[0]) throw new AppError("ほかの人が先に保存しました。再読み込みしてから編集してください", 409, "version_conflict");
    await appendAudit(tx, {
      entityType: "article",
      entityId: row.id,
      actorUserId: input.actor.id,
      viewerSub: input.actor.viewerSub,
      action: "update",
      fromStatus: row.status,
      toStatus: row.status,
      payload: { version: input.version + 1, slug },
    });
  });
  return getArticle(input.actor, input.id);
}

export async function requestPublication(input: { actor: Actor; id: string }): Promise<ArticleDetail> {
  let title = "";
  let kind: ArticleKind = "blog";
  let slug = "";
  await withTransaction(async (tx) => {
    const row = await rowById(input.id, tx);
    if (row.author_id !== input.actor.id && !isArticleEditor(input.actor)) {
      throw new AppError("この記事の公開を依頼する権限がありません", 403, "forbidden");
    }
    if (row.status !== "draft") throw new AppError("この状態では操作できません", 409, "invalid_transition");
    if (!row.body_md.trim()) throw new AppError("本文を入力してください", 400, "validation");
    title = row.title;
    kind = row.kind;
    slug = row.slug;
    await tx.query("update articles set review_state = 'requested', review_note = '', updated_at = now() where id = $1", [row.id]);
    await appendAudit(tx, {
      entityType: "article",
      entityId: row.id,
      actorUserId: input.actor.id,
      viewerSub: input.actor.viewerSub,
      action: "request_publication",
      fromStatus: "draft",
      toStatus: "draft",
    });
  });
  await safeNotify({
    role: "ospo",
    title: "記事の公開依頼",
    body: `${title} の公開依頼が届きました。`,
    href: `/${kind}/${slug}`,
  });
  return getArticle(input.actor, input.id);
}

export async function returnArticle(input: { actor: Actor; id: string; note?: string }): Promise<ArticleDetail> {
  if (!isArticleEditor(input.actor)) throw new AppError("この操作を行う権限がありません", 403, "forbidden");
  let row: ArticleRow | null = null;
  await withTransaction(async (tx) => {
    row = await rowById(input.id, tx);
    if (row.status !== "draft") throw new AppError("この状態では操作できません", 409, "invalid_transition");
    const note = (input.note ?? "").trim().slice(0, 500);
    await tx.query("update articles set review_state = 'returned', review_note = $2, updated_at = now() where id = $1", [row.id, note]);
    await appendAudit(tx, {
      entityType: "article",
      entityId: row.id,
      actorUserId: input.actor.id,
      viewerSub: input.actor.viewerSub,
      action: "return",
      comment: note,
    });
  });
  const saved = row as ArticleRow | null;
  if (saved && saved.author_id !== input.actor.id) {
    await safeNotify({
      userId: saved.author_id,
      title: "記事が差し戻されました",
      body: `${saved.title} が差し戻されました。`,
      href: `/${saved.kind}/${saved.slug}`,
    });
  }
  return getArticle(input.actor, input.id);
}

export async function publishArticle(input: {
  actor: Actor;
  id: string;
  sendEmail?: boolean;
}): Promise<{ article: ArticleDetail; mailing: { id: string; status: string } | null }> {
  if (!isArticleEditor(input.actor)) throw new AppError("記事を公開する権限がありません", 403, "forbidden");
  let mailingId: string | null = null;
  let republished = false;
  await withTransaction(async (tx) => {
    const row = await rowById(input.id, tx);
    if (row.status === "published") {
      republished = true;
      return;
    }
    if (!row.body_md.trim()) throw new AppError("本文を入力してください", 400, "validation");
    await tx.query(
      `update articles set status = 'published', review_state = 'none', review_note = '', published_at = now(),
         published_by = $2, updated_at = now() where id = $1`,
      [row.id, input.actor.id],
    );
    await appendAudit(tx, {
      entityType: "article",
      entityId: row.id,
      actorUserId: input.actor.id,
      viewerSub: input.actor.viewerSub,
      action: "publish",
      fromStatus: "draft",
      toStatus: "published",
      payload: { sendEmail: Boolean(input.sendEmail) && row.kind === "blog" },
    });
    if (row.kind === "blog" && input.sendEmail) {
      mailingId = randomUUID();
      await tx.query(
        `insert into blog_mailings (id, article_id, requested_by, status) values ($1, $2, $3, 'queued')
         on conflict (article_id) do nothing`,
        [mailingId, row.id, input.actor.id],
      );
    }
  });
  if (mailingId) {
    const { enqueueJob } = await import("./jobs");
    await enqueueJob("blog-mail", { mailingId });
  }
  void republished;
  return { article: await getArticle(input.actor, input.id), mailing: mailingId ? { id: mailingId, status: "queued" } : null };
}

/** OSPO can email an already published blog post later, once only. */
export async function queueBlogMailing(input: { actor: Actor; id: string }): Promise<{ id: string; status: string }> {
  if (!isArticleEditor(input.actor)) throw new AppError("この操作を行う権限がありません", 403, "forbidden");
  const row = await rowById(input.id);
  if (row.kind !== "blog" || row.status !== "published") throw new AppError("この状態では操作できません", 409, "invalid_transition");
  const existing = await sql<{ id: string }>("select id from blog_mailings where article_id = $1", [row.id]);
  if (existing[0]) throw new AppError("この記事はすでにメール配信しています", 409, "already_sent");
  const id = randomUUID();
  await withTransaction(async (tx) => {
    await tx.query("insert into blog_mailings (id, article_id, requested_by, status) values ($1, $2, $3, 'queued')", [id, row.id, input.actor.id]);
    await appendAudit(tx, {
      entityType: "article",
      entityId: row.id,
      actorUserId: input.actor.id,
      viewerSub: input.actor.viewerSub,
      action: "email",
    });
  });
  const { enqueueJob } = await import("./jobs");
  await enqueueJob("blog-mail", { mailingId: id });
  return { id, status: "queued" };
}

export async function unpublishArticle(input: { actor: Actor; id: string }): Promise<ArticleDetail> {
  if (!isArticleEditor(input.actor)) throw new AppError("この操作を行う権限がありません", 403, "forbidden");
  await withTransaction(async (tx) => {
    const row = await rowById(input.id, tx);
    if (row.status !== "published") throw new AppError("この状態では操作できません", 409, "invalid_transition");
    await tx.query("update articles set status = 'draft', updated_at = now() where id = $1", [row.id]);
    await appendAudit(tx, {
      entityType: "article",
      entityId: row.id,
      actorUserId: input.actor.id,
      viewerSub: input.actor.viewerSub,
      action: "unpublish",
      fromStatus: "published",
      toStatus: "draft",
    });
  });
  return getArticle(input.actor, input.id);
}

export async function deleteArticleDraft(input: { actor: Actor; id: string }): Promise<void> {
  await withTransaction(async (tx) => {
    const row = await rowById(input.id, tx);
    if (!(isArticleEditor(input.actor) || row.author_id === input.actor.id)) {
      throw new AppError("この記事を削除する権限がありません", 403, "forbidden");
    }
    if (row.status !== "draft") throw new AppError("公開中の記事は削除できません", 409, "invalid_transition");
    const mailed = await tx.query<{ id: string }>("select id from blog_mailings where article_id = $1", [row.id]);
    if (mailed[0]) throw new AppError("公開中の記事は削除できません", 409, "invalid_transition");
    await tx.query("delete from articles where id = $1", [row.id]);
    await appendAudit(tx, {
      entityType: "article",
      entityId: row.id,
      actorUserId: input.actor.id,
      viewerSub: input.actor.viewerSub,
      action: "delete_draft",
      fromStatus: "draft",
      payload: { slug: row.slug, kind: row.kind },
    });
  });
}

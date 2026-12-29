"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useState } from "react";
import { STARTER_ARTICLES, STARTER_BLOG_POSTS } from "@/src/shared/article-starters";
import { renderMarkdownLite } from "@/src/shared/markdown-lite";
import {
  articlePermissions,
  canSeeArticle,
  changedSinceRequest,
  seesAllDrafts,
  slugifyTitle,
  type ContentArticle,
  type ContentCard,
  type ContentKind,
  type MailingView,
} from "@/src/shared/content-model";
import { INITIAL_DEMO_USERS } from "./seed";
import { useDemo } from "./store";

export type DemoArticle = ContentCard & { bodyMd: string };

export type DemoMailing = MailingView & { articleId: string };

export type ContentActionInput = { version?: number; confirmChanged?: boolean; sendEmail?: boolean; note?: string };

function notConfigured(articleId: string): DemoMailing {
  return { articleId, status: "skipped", skipReason: "not_configured", sent: 0, failed: 0, possiblySent: 0, resendable: false, skipped: 0, pending: 0 };
}

export type DemoContentState = {
  articles: DemoArticle[];
  mailings: DemoMailing[];
  subscriptions: Record<string, boolean>;
};

const KEY = "ospo_static_demo_content_v1";
const SEEDED_SLUGS = new Set<string>();

export function initialContentState(): DemoContentState {
  const ospo = INITIAL_DEMO_USERS.find((user) => user.role === "ospo") ?? INITIAL_DEMO_USERS[0];
  const now = Date.now();
  const day = 86_400_000;
  const articles: DemoArticle[] = [];
  STARTER_ARTICLES.forEach((item, index) => {
    const at = new Date(now - (30 - index) * day).toISOString();
    articles.push({
      id: "lib-" + item.slug,
      kind: "library",
      category: item.category,
      language: item.language,
      title: item.title,
      slug: item.slug,
      summary: item.summary,
      tags: item.tags,
      authorId: ospo.id,
      authorName: ospo.name,
      status: "published",
      reviewState: "none",
      reviewNote: "",
      requestedVersion: null,
      example: item.example,
      version: 1,
      publishedAt: at,
      updatedAt: at,
      bodyMd: item.bodyMd.trim() + "\n",
    });
  });
  STARTER_BLOG_POSTS.forEach((item, index) => {
    const at = new Date(now - (7 - index) * day).toISOString();
    articles.push({
      id: "blog-" + item.slug,
      kind: "blog",
      category: "",
      language: item.language,
      title: item.title,
      slug: item.slug,
      summary: item.summary,
      tags: item.tags,
      authorId: ospo.id,
      authorName: ospo.name,
      status: "published",
      reviewState: "none",
      reviewNote: "",
      requestedVersion: null,
      example: false,
      version: 1,
      publishedAt: at,
      updatedAt: at,
      bodyMd: item.bodyMd.trim() + "\n",
    });
  });
  for (const article of articles) SEEDED_SLUGS.add(article.kind + "/" + article.slug);
  return { articles, mailings: [], subscriptions: {} };
}

initialContentState();

export function demoArticleHref(article: { kind: ContentKind; slug: string }): string {
  return SEEDED_SLUGS.has(article.kind + "/" + article.slug)
    ? `/${article.kind}/${article.slug}`
    : `/${article.kind}/view?slug=${encodeURIComponent(article.slug)}`;
}

export function demoEditHref(article: { kind: ContentKind; slug: string }): string {
  return `/${article.kind}/edit?slug=${encodeURIComponent(article.slug)}`;
}

function load(): DemoContentState {
  const initial = initialContentState();
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as DemoContentState;
      if (parsed && Array.isArray(parsed.articles)) {
        return { articles: parsed.articles, mailings: parsed.mailings ?? [], subscriptions: parsed.subscriptions ?? {} };
      }
    }
  } catch {
    /* storage unavailable */
  }
  return initial;
}

function save(state: DemoContentState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable */
  }
}

export type DemoContentError = { status: number; error: string };

export function useDemoContent() {
  const { actor, state: demoState } = useDemo();
  const [content, setContent] = useState<DemoContentState>(() => initialContentState());
  const [ready, setReady] = useState(false);
  const held = actor.capabilities;

  useEffect(() => {
    setContent(load());
    setReady(true);
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY) setContent(load());
    };
    const onReset = () => setContent(initialContentState());
    window.addEventListener("storage", onStorage);
    window.addEventListener("ospo-demo-reset", onReset);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("ospo-demo-reset", onReset);
    };
  }, []);
  const resetMarker = demoState;
  useEffect(() => {
    setContent(load());
  }, [resetMarker]);

  const commit = useCallback((updater: (prev: DemoContentState) => DemoContentState) => {
    setContent((prev) => {
      const next = updater(prev);
      save(next);
      return next;
    });
  }, []);

  const canSee = (article: DemoArticle) => canSeeArticle(held, actor.id, article);
  const allowed = (article: DemoArticle) => articlePermissions(held, actor.id, article);

  function view(article: DemoArticle): ContentArticle {
    return { ...article, bodyHtml: renderMarkdownLite(article.bodyMd), ...allowed(article) };
  }

  function list(kind: ContentKind, query: { q?: string; category?: string; tag?: string; language?: string; scope?: string }): ContentCard[] {
    const scope = query.scope ?? "published";
    const keyword = query.q?.trim().toLowerCase();
    return content.articles
      .filter((article) => article.kind === kind)
      .filter((article) => {
        if (scope === "mine" && article.authorId !== actor.id) return false;
        if (scope === "published" && article.status !== "published") return false;
        if (scope === "drafts" && article.status !== "draft") return false;
        return canSee(article);
      })
      .filter((article) => !query.category || article.category === query.category)
      .filter((article) => !query.tag || article.tags.includes(query.tag))
      .filter((article) => !(query.language === "ja" || query.language === "en") || article.language === query.language)
      .filter((article) => !keyword || `${article.title}\n${article.summary}\n${article.tags.join(" ")}\n${article.bodyMd}`.toLowerCase().includes(keyword))
      .sort((a, b) => (b.publishedAt ?? b.updatedAt).localeCompare(a.publishedAt ?? a.updatedAt));
  }

  function tags(kind: ContentKind, scope = "published"): { tag: string; count: number }[] {
    const counts = new Map<string, number>();
    for (const item of list(kind, { scope })) for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    return [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }

  function find(kind: ContentKind, slug: string): ContentArticle | null {
    const article = content.articles.find((item) => item.kind === kind && item.slug === slug);
    return article && canSee(article) ? view(article) : null;
  }

  function uniqueSlug(articles: DemoArticle[], kind: ContentKind, wanted: string, explicit: boolean, exceptId?: string): string | null {
    let slug = wanted || "article";
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const clash = articles.find((item) => item.kind === kind && item.slug === slug && item.id !== exceptId);
      if (!clash) return slug;
      if (explicit) return null;
      slug = `${wanted}-${attempt + 2}`;
    }
    return `${wanted}-${Date.now().toString(36)}`;
  }

  function cleanTags(value: unknown): string[] {
    const list = Array.isArray(value) ? value.map(String) : typeof value === "string" ? value.split(/[,、]/) : [];
    return [...new Set(list.map((tag) => tag.trim().replace(/^#/, "")).filter(Boolean))].slice(0, 12);
  }

  type Input = Record<string, unknown>;

  function create(input: Input): { ok: boolean; status?: number; error?: string; article?: DemoArticle } {
    const title = String(input.title ?? "").trim();
    if (!title) return { ok: false, status: 400, error: "タイトルを入力してください" };
    const kind: ContentKind = input.kind === "library" ? "library" : "blog";
    if (!held.has(`${kind}.write`)) return { ok: false, status: 403, error: "記事を書く権限がありません" };
    const current = load();
    const explicit = Boolean(String(input.slug ?? "").trim());
    const slug = uniqueSlug(current.articles, kind, slugifyTitle(String(input.slug ?? "").trim() || title), explicit);
    if (!slug) return { ok: false, status: 409, error: "このスラッグはすでに使われています" };
    const at = new Date().toISOString();
    const article: DemoArticle = {
      id: "art-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      kind,
      category: kind === "library" ? String(input.category || "guides") : "",
      language: input.language === "en" ? "en" : "ja",
      title,
      slug,
      summary: String(input.summary ?? "").trim(),
      tags: cleanTags(input.tags),
      authorId: actor.id,
      authorName: actor.name,
      status: "draft",
      reviewState: "none",
      reviewNote: "",
      requestedVersion: null,
      example: false,
      version: 1,
      publishedAt: null,
      updatedAt: at,
      bodyMd: String(input.bodyMd ?? ""),
    };
    const next = { ...current, articles: [article, ...current.articles] };
    save(next);
    setContent(next);
    return { ok: true, article };
  }

  function update(id: string, input: Input): { ok: boolean; status?: number; error?: string; article?: DemoArticle } {
    const current = load();
    const article = current.articles.find((item) => item.id === id);
    if (!article) return { ok: false, status: 404, error: "記事が見つかりません" };
    if (!allowed(article).canEdit) return { ok: false, status: 403, error: "この記事を編集する権限がありません" };
    if (Number(input.version) !== article.version) {
      return { ok: false, status: 409, error: "ほかの人が先に保存しました。再読み込みしてから編集してください" };
    }
    let slug = article.slug;
    const wanted = String(input.slug ?? "").trim();
    if (wanted && slugifyTitle(wanted) !== article.slug) {
      const next = uniqueSlug(current.articles, article.kind, slugifyTitle(wanted), true, article.id);
      if (!next) return { ok: false, status: 409, error: "このスラッグはすでに使われています" };
      slug = next;
    }
    const updated: DemoArticle = {
      ...article,
      slug,
      title: input.title === undefined ? article.title : String(input.title).trim() || article.title,
      category: article.kind === "library" && input.category ? String(input.category) : article.category,
      language: input.language === "en" || input.language === "ja" ? input.language : article.language,
      summary: input.summary === undefined ? article.summary : String(input.summary).trim(),
      tags: input.tags === undefined ? article.tags : cleanTags(input.tags),
      bodyMd: input.bodyMd === undefined ? article.bodyMd : String(input.bodyMd),
      version: article.version + 1,
      updatedAt: new Date().toISOString(),
    };
    const next = { ...current, articles: current.articles.map((item) => (item.id === id ? updated : item)) };
    save(next);
    setContent(next);
    return { ok: true, article: updated };
  }

  function act(id: string, action: string, extra: ContentActionInput = {}): { ok: boolean; error?: string } {
    const current = load();
    const article = current.articles.find((item) => item.id === id);
    if (!article) return { ok: false, error: "記事が見つかりません" };
    const replace = (patch: Partial<DemoArticle>, mailings = current.mailings) => {
      const next = { ...current, mailings, articles: current.articles.map((item) => (item.id === id ? { ...item, ...patch, updatedAt: new Date().toISOString() } : item)) };
      save(next);
      setContent(next);
    };
    const stale = extra.version === article.version ? null : { ok: false, error: "画面を開いた後に記事が変わりました。再読み込みして内容を確認してください" };
    if (action === "request") {
      if (!allowed(article).canManageDraft) return { ok: false, error: "この記事の公開を依頼する権限がありません" };
      if (!article.bodyMd.trim()) return { ok: false, error: "本文を入力してください" };
      if (stale) return stale;
      replace({ reviewState: "requested", requestedVersion: article.version, reviewNote: "" });
      return { ok: true };
    }
    if (action === "email" ? !allowed(article).canMail : action !== "delete" && !allowed(article).canPublish) return { ok: false, error: "この操作を行う権限がありません" };
    if (action === "publish") {
      if (stale) return stale;
      if (article.status === "published") return { ok: true };
      if (changedSinceRequest(article) && !extra.confirmChanged) {
        return { ok: false, error: "公開依頼の後に記事が変わりました。内容を確認してから公開してください" };
      }
      let mailings = current.mailings;
      if (article.kind === "blog" && extra.sendEmail && !mailings.some((m) => m.articleId === id)) {
        mailings = [...mailings, notConfigured(id)];
      }
      replace({ status: "published", reviewState: "none", reviewNote: "", publishedAt: new Date().toISOString() }, mailings);
      return { ok: true };
    }
    if (action === "return") {
      replace({ reviewState: "returned", reviewNote: (extra.note ?? "").slice(0, 500) });
      return { ok: true };
    }
    if (action === "unpublish") {
      replace({ status: "draft" });
      return { ok: true };
    }
    if (action === "email") {
      if (current.mailings.some((m) => m.articleId === id)) return { ok: false, error: "この記事はすでにメール配信しています" };
      const next = { ...current, mailings: [...current.mailings, notConfigured(id)] };
      save(next);
      setContent(next);
      return { ok: true };
    }
    if (action === "delete") {
      if (!allowed(article).canManageDraft) return { ok: false, error: "この記事を削除する権限がありません" };
      const next = { ...current, articles: current.articles.filter((item) => item.id !== id) };
      save(next);
      setContent(next);
      return { ok: true };
    }
    return { ok: false, error: "操作が不正です" };
  }

  const requests = content.articles.filter((article) => allowed(article).canPublish && article.status === "draft" && article.reviewState === "requested");

  return {
    ready,
    allDrafts: (kind: ContentKind) => seesAllDrafts(held, kind),
    actor,
    content,
    list,
    tags,
    find,
    create,
    update,
    act,
    requests,
    mailingFor: (articleId: string) => content.mailings.find((m) => m.articleId === articleId) ?? null,
    optedIn: Boolean(content.subscriptions[actor.id]),
    setOptIn: (value: boolean) => commit((prev) => ({ ...prev, subscriptions: { ...prev.subscriptions, [actor.id]: value } })),
  };
}

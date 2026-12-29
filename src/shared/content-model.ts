// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Capability } from "./capabilities";

export const CONTENT_KINDS = ["blog", "library"] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];
export type ContentCategory = "case-study" | "licenses" | "guides";
export type ContentLanguage = "ja" | "en";

export const CONTENT_CATEGORIES: ContentCategory[] = ["case-study", "licenses", "guides"];

export type ContentCard = {
  id: string;
  kind: ContentKind;
  category: string;
  language: ContentLanguage;
  title: string;
  slug: string;
  summary: string;
  tags: string[];
  authorId: string;
  authorName: string;
  status: "draft" | "published";
  reviewState: "none" | "requested" | "returned";
  reviewNote: string;
  requestedVersion: number | null;
  example: boolean;
  version: number;
  publishedAt: string | null;
  updatedAt: string;
};

export type ContentPermissions = {
  canEdit: boolean;
  canManageDraft: boolean;
  canPublish: boolean;
  canMail: boolean;
};

export type ContentArticle = ContentCard & ContentPermissions & { bodyMd: string; bodyHtml: string };

export function changedSinceRequest(article: Pick<ContentCard, "status" | "reviewState" | "requestedVersion" | "version">): boolean {
  return article.status === "draft" && article.reviewState === "requested" && article.requestedVersion !== article.version;
}

type Held = ReadonlySet<Capability>;

export function seesAllDrafts(held: Held, kind: ContentKind): boolean {
  return held.has(`${kind}.edit.any`) || held.has(`${kind}.publish`);
}

export function canSeeArticle(held: Held, userId: string, article: Pick<ContentCard, "kind" | "authorId" | "status">): boolean {
  if (seesAllDrafts(held, article.kind)) return true;
  if (article.status === "published") return held.has(`${article.kind}.read`);
  return article.authorId === userId && held.has(`${article.kind}.write`);
}

export function articlePermissions(held: Held, userId: string, article: Pick<ContentCard, "kind" | "authorId" | "status">): ContentPermissions {
  const draft = article.status === "draft";
  const editsAny = held.has(`${article.kind}.edit.any`);
  const canManageDraft = draft && (editsAny || (article.authorId === userId && held.has(`${article.kind}.write`)));
  return {
    canEdit: editsAny || canManageDraft,
    canManageDraft,
    canPublish: held.has(`${article.kind}.publish`),
    canMail: article.kind === "blog" && held.has("blog.mail.send"),
  };
}

export type ContentDraftInput = {
  kind: ContentKind;
  category?: string;
  language: ContentLanguage;
  title: string;
  slug?: string;
  summary: string;
  tags: string;
  bodyMd: string;
};

export type MailingView = {
  status: string;
  skipReason: string;
  sent: number;
  failed: number;
  /** The app stopped while it sent these. They may have arrived. */
  uncertain: number;
  resendable: boolean;
  skipped: number;
  pending: number;
};

export function contentHref(kind: ContentKind, slug: string): string {
  return `/${kind}/${encodeURIComponent(slug)}`;
}

export function slugifyTitle(text: string): string {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

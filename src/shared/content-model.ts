// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
// View types shared by the server pages, client components and the static demo.
export type ContentKind = "blog" | "library";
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
  example: boolean;
  version: number;
  publishedAt: string | null;
  updatedAt: string;
};

export type ContentArticle = ContentCard & {
  bodyMd: string;
  bodyHtml: string;
  canEdit: boolean;
  canPublish: boolean;
};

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

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { HomeCard, HomeCardProps } from "@/modules/server-types";
import { can } from "@/src/server/authorize";
import { messages } from "@/src/shared/messages";
import { listArticles, type ArticleKind } from "./articles";

export const homeCard = (kind: ArticleKind) => async ({ actor, locale }: HomeCardProps): Promise<HomeCard> => {
  const m = messages(locale);
  const items = await listArticles(actor, { kind, limit: 3 });
  const blog = kind === "blog";
  return {
    title: blog ? m.contentLatestBlog : m.contentLibraryPicks,
    empty: blog ? m.contentBlogEmpty : m.contentEmpty,
    items: items.map(({ title, summary, slug }) => ({ title, text: summary, href: `/${kind}/${encodeURIComponent(slug)}` })),
    href: `/${kind}`,
    action: blog && can(actor, "blog.write") ? { label: m.contentWrite, href: "/blog/new" } : undefined,
  };
};

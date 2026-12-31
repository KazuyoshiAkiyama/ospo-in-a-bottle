// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { ContentListView, type ContentScope } from "@/modules/_articles/components/content-views";
import type { PageProps } from "@/modules/server-types";
import { qualifiedUserIds } from "@/src/server/prereview";
import { can } from "@/src/server/authorize";
import { listArticles, type ArticleKind } from "../articles";
import { seesAllDrafts } from "../model";

export const listPage = (kind: ArticleKind) => async ({ actor, locale, searchParams }: PageProps) => {
  const one = (key: string) => {
    const value = searchParams[key];
    return typeof value === "string" ? value : "";
  };
  const allDrafts = seesAllDrafts(actor.capabilities, kind);
  const scopeParam = one("scope");
  const scope: ContentScope = scopeParam === "mine" ? "mine" : scopeParam === "drafts" && allDrafts ? "drafts" : "published";
  const query = { q: one("q"), category: one("category"), tag: one("tag"), language: one("lang"), scope };
  const [items, tagSource] = await Promise.all([
    listArticles(actor, { kind, ...query }),
    listArticles(actor, { kind, scope }),
  ]);
  const counts = new Map<string, number>();
  for (const item of tagSource) for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const tags = [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  return <ContentListView kind={kind} locale={locale} items={items} tags={tags} query={query} allDrafts={allDrafts} canWrite={can(actor, `${kind}.write`)} qualified={await qualifiedUserIds()} />;
};

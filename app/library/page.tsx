// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { ContentListView, type ContentScope } from "@/components/content-views";
import { listArticles, type ArticleKind } from "@/src/server/articles";
import { can } from "@/src/server/authorize";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { seesAllDrafts } from "@/src/shared/content-model";

const KIND: ArticleKind = "library";

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const raw = await searchParams;
  const one = (key: string) => (typeof raw[key] === "string" ? (raw[key] as string) : "");
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const allDrafts = seesAllDrafts(actor.capabilities, KIND);
    const scopeParam = one("scope");
    const scope: ContentScope = scopeParam === "mine" ? "mine" : scopeParam === "drafts" && allDrafts ? "drafts" : "published";
    const query = { q: one("q"), category: one("category"), tag: one("tag"), language: one("lang"), scope };
    const [items, tagSource] = await Promise.all([
      listArticles(actor, { kind: KIND, ...query }),
      listArticles(actor, { kind: KIND, scope }),
    ]);
    const counts = new Map<string, number>();
    for (const item of tagSource) for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    const tags = [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
    return <ContentListView kind={KIND} locale={locale} items={items} tags={tags} query={query} allDrafts={allDrafts} canWrite={can(actor, `${KIND}.write`)} />;
  });
}

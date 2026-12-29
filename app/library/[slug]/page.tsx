// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { ContentActions } from "@/components/content-actions";
import { ContentArticleView } from "@/components/content-views";
import { getArticleBySlug } from "@/src/server/articles";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";

export default async function LibraryArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const locale = await getLocale();
  const { slug } = await params;
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const article = await getArticleBySlug(actor, "library", decodeURIComponent(slug));
    return (
      <ContentArticleView
        locale={locale}
        article={article}
        actions={<ContentActions article={article} mailing={null} mailConfigured={false} />}
      />
    );
  });
}

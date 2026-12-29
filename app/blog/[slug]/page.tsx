// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { ContentActions, MailingPanel } from "@/components/content-actions";
import { ContentArticleView } from "@/components/content-views";
import { getArticleBySlug } from "@/src/server/articles";
import { blogMailConfigured, mailingForArticle } from "@/src/server/blog-mail";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";

export default async function BlogArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const locale = await getLocale();
  const { slug } = await params;
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const article = await getArticleBySlug(actor, "blog", decodeURIComponent(slug));
    const mailing = article.canMail ? await mailingForArticle(article.id) : null;
    const mailConfigured = blogMailConfigured();
    return (
      <ContentArticleView
        locale={locale}
        article={article}
        actions={
          <ContentActions
            article={article}
            mailing={mailing}
            mailConfigured={mailConfigured}
          />
        }
        mailPanel={article.canMail ? <MailingPanel mailing={mailing} mailConfigured={mailConfigured} /> : null}
      />
    );
  });
}

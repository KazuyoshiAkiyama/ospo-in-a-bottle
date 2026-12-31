// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { ContentActions, MailingPanel } from "@/modules/_articles/components/content-actions";
import { ContentArticleView } from "@/modules/_articles/components/content-views";
import type { PageProps } from "@/modules/server-types";
import { qualifiedUserIds } from "@/src/server/prereview";
import { getArticleBySlug, type ArticleKind } from "../articles";
import { blogMailConfigured, mailingForArticle } from "../blog-mail";

export const articlePage = (kind: ArticleKind) => async ({ actor, locale, params }: PageProps) => {
  const article = await getArticleBySlug(actor, kind, params.slug);
  const mailing = article.canMail ? await mailingForArticle(article.id) : null;
  const mailConfigured = article.canMail && blogMailConfigured();
  return (
    <ContentArticleView
      locale={locale}
      article={article}
      qualified={await qualifiedUserIds()}
      actions={<ContentActions article={article} mailing={mailing} mailConfigured={mailConfigured} />}
      mailPanel={article.canMail ? <MailingPanel mailing={mailing} mailConfigured={mailConfigured} /> : null}
    />
  );
};

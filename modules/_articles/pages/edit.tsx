// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { ContentEditor } from "@/modules/_articles/components/content-editor";
import type { PageProps } from "@/modules/server-types";
import { AppError } from "@/src/server/errors";
import { getArticleBySlug, type ArticleKind } from "../articles";

export const editPage = (kind: ArticleKind) => async ({ actor, params }: PageProps) => {
  const article = await getArticleBySlug(actor, kind, params.slug);
  if (!article.canEdit) throw new AppError("この記事を編集する権限がありません", 403, "forbidden");
  return <ContentEditor kind={kind} article={article} staff={article.canPublish} />;
};

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { ContentEditor } from "@/components/content-editor";
import { getArticleBySlug } from "@/src/server/articles";
import { AppError } from "@/src/server/errors";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";

export default async function EditLibraryPage({ params }: { params: Promise<{ slug: string }> }) {
  const locale = await getLocale();
  const { slug } = await params;
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const article = await getArticleBySlug(actor, "library", decodeURIComponent(slug));
    if (!article.canEdit) throw new AppError("この記事を編集する権限がありません", 403, "forbidden");
    return <ContentEditor kind="library" article={article} staff={article.canPublish} />;
  });
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { ContentEditor } from "@/components/content-editor";
import { assertKindEnabled, isArticleEditor } from "@/src/server/articles";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";

export default async function NewLibraryPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    assertKindEnabled("library");
    return <ContentEditor kind="library" staff={isArticleEditor(actor)} />;
  });
}

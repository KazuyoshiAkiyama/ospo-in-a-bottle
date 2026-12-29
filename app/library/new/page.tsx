// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { ContentEditor } from "@/components/content-editor";
import { can, requireCapability } from "@/src/server/authorize";
import { requireFeature } from "@/src/server/features";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";

export default async function NewLibraryPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    requireFeature("library");
    requireCapability(actor, "library.write", "記事を書く権限がありません");
    return <ContentEditor kind="library" staff={can(actor, "library.publish")} />;
  });
}

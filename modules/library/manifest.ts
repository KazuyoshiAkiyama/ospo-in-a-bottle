// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { FolderManifest } from "../types";

export const manifest = {
  id: "library",
  label: { ja: "ライブラリ", en: "Library" },
  api: 1,
  dependsOn: [],
  paths: ["/library", "/api/articles"],
  pages: ["/library", "/library/new", "/library/:slug", "/library/:slug/edit"],
  apiRoutes: ["/api/articles", "/api/articles/:id"],
  areas: [{ id: "library", label: { ja: "読み物", en: "Library" } }],
  capabilities: [
    { id: "library.read", area: "library", label: { ja: "公開された読み物を読む", en: "Read published library articles" } },
    { id: "library.write", area: "library", label: { ja: "自分の読み物を書き、公開を依頼する", en: "Write own library articles and ask for publication" } },
    { id: "library.edit.any", area: "library", label: { ja: "他の利用者の読み物も編集する", en: "Edit library articles by others" } },
    { id: "library.publish", area: "library", label: { ja: "読み物の公開・差し戻し・公開の取り消しをする", en: "Publish, return, and unpublish library articles" } },
  ],
} as const satisfies FolderManifest;

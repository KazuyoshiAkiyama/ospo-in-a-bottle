// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { FolderManifest } from "../types";

export const manifest = {
  id: "articles",
  label: { ja: "ブログとライブラリ", en: "Blog and library" },
  dependsOn: [],
  paths: ["/blog", "/library", "/api/articles", "/api/blog"],
  pages: [
    "/blog", "/blog/new", "/blog/unsubscribe", "/blog/:slug", "/blog/:slug/edit",
    "/library", "/library/new", "/library/:slug", "/library/:slug/edit",
  ],
  api: ["/api/articles", "/api/articles/:id", "/api/blog/subscription", "/api/blog/unsubscribe"],
  areas: [
    { id: "blog", label: { ja: "ブログ", en: "Blog" } },
    { id: "library", label: { ja: "読み物", en: "Library" } },
  ],
  capabilities: [
    { id: "blog.read", area: "blog", label: { ja: "公開されたブログの記事を読む", en: "Read published blog posts" } },
    { id: "blog.write", area: "blog", label: { ja: "自分のブログの記事を書き、公開を依頼する", en: "Write own blog posts and ask for publication" } },
    { id: "blog.edit.any", area: "blog", label: { ja: "他の利用者のブログの記事も編集する", en: "Edit blog posts by others" } },
    { id: "blog.publish", area: "blog", label: { ja: "ブログの記事の公開・差し戻し・公開の取り消しをする", en: "Publish, return, and unpublish blog posts" } },
    { id: "blog.mail.send", area: "blog", label: { ja: "ブログの記事をメールで配信する", en: "Send blog posts by email" } },
    { id: "blog.subscribe", area: "blog", label: { ja: "ブログのメール配信を受け取る", en: "Subscribe to blog email" } },
    { id: "library.read", area: "library", label: { ja: "公開された読み物を読む", en: "Read published library articles" } },
    { id: "library.write", area: "library", label: { ja: "自分の読み物を書き、公開を依頼する", en: "Write own library articles and ask for publication" } },
    { id: "library.edit.any", area: "library", label: { ja: "他の利用者の読み物も編集する", en: "Edit library articles by others" } },
    { id: "library.publish", area: "library", label: { ja: "読み物の公開・差し戻し・公開の取り消しをする", en: "Publish, return, and unpublish library articles" } },
  ],
} as const satisfies FolderManifest;

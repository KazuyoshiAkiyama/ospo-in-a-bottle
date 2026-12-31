// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { FolderManifest } from "../types";

export const manifest = {
  id: "blog",
  label: { ja: "ブログとメール配信", en: "Blog and its email" },
  api: 1,
  dependsOn: [],
  paths: ["/blog", "/api/blog", "/api/articles"],
  pages: ["/blog", "/blog/new", "/blog/unsubscribe", "/blog/:slug", "/blog/:slug/edit"],
  apiRoutes: ["/api/blog/subscription", "/api/blog/unsubscribe", "/api/articles", "/api/articles/:id"],
  areas: [{ id: "blog", label: { ja: "ブログ", en: "Blog" } }],
  capabilities: [
    { id: "blog.read", area: "blog", label: { ja: "公開されたブログの記事を読む", en: "Read published blog posts" } },
    { id: "blog.write", area: "blog", label: { ja: "自分のブログの記事を書き、公開を依頼する", en: "Write own blog posts and ask for publication" } },
    { id: "blog.edit.any", area: "blog", label: { ja: "他の利用者のブログの記事も編集する", en: "Edit blog posts by others" } },
    { id: "blog.publish", area: "blog", label: { ja: "ブログの記事の公開・差し戻し・公開の取り消しをする", en: "Publish, return, and unpublish blog posts" } },
    { id: "blog.mail.send", area: "blog", label: { ja: "ブログの記事をメールで配信する", en: "Send blog posts by email" } },
    { id: "blog.subscribe", area: "blog", label: { ja: "ブログのメール配信を受け取る", en: "Subscribe to blog email" } },
  ],
} as const satisfies FolderManifest;

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { ModuleManifest } from "./types";

export const builtin = [
  {
    id: "requests",
    label: { ja: "申請、プロジェクト、資格、研修", en: "Requests, projects, qualifications, and training" },
    dependsOn: [],
    paths: [
      "/applications", "/projects", "/qualifications", "/training", "/contribution-notes",
      "/api/applications", "/api/inbox", "/api/projects", "/api/qualifications", "/api/training", "/api/contribution-notes",
    ],
  },
  {
    id: "events",
    label: { ja: "イベント、登壇、協賛、CFP の下書き", en: "Events, talks, sponsorship, and CFP drafts" },
    dependsOn: ["requests"],
    paths: ["/events", "/cfp", "/api/events", "/api/cfp"],
  },
  {
    id: "articles",
    label: { ja: "ブログとライブラリ", en: "Blog and library" },
    dependsOn: [],
    paths: ["/blog", "/library", "/api/articles", "/api/blog"],
  },
  {
    id: "community",
    label: { ja: "コミュニティ", en: "Community" },
    dependsOn: [],
    paths: ["/community", "/api/community"],
  },
  {
    id: "amounts",
    label: { ja: "金額", en: "Amounts" },
    dependsOn: [],
    paths: ["/amounts", "/api/amounts"],
  },
  {
    id: "mcp",
    label: { ja: "MCP サーバー", en: "MCP server" },
    dependsOn: [],
    paths: ["/api/mcp", "/api/account/mcp-tokens"],
  },
] as const satisfies readonly ModuleManifest[];

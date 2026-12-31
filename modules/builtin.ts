// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { manifest as blog } from "./blog/manifest";
import { manifest as library } from "./library/manifest";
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
    label: { ja: "イベント、登壇、協賛", en: "Events, talks, and sponsorship" },
    dependsOn: ["requests"],
    paths: ["/events", "/api/events"],
  },
  {
    id: "cfp",
    label: { ja: "CFP の下書きと締切のお知らせ", en: "CFP drafts and deadline reminders" },
    dependsOn: ["events"],
    paths: ["/cfp", "/api/cfp"],
  },
  blog,
  library,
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

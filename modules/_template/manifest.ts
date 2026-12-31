// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { ExternalManifest } from "../types";

export const manifest = {
  id: "template",
  owner: "your-github-account",
  label: { ja: "ひな型", en: "Template" },
  api: 1,
  dependsOn: [],
  paths: ["/template", "/api/template"],
  pages: ["/template", "/template/:name"],
  apiRoutes: ["/api/template"],
  areas: [{ id: "template", label: { ja: "ひな型", en: "Template" } }],
  capabilities: [{ id: "template.read", area: "template", label: { ja: "ひな型を見る", en: "View the template" } }],
  errors: { "ひな型を見る権限がありません": "You do not have permission to view the template" },
  notices: { "template-weekly": { ja: "ひな型の週次のお知らせ", en: "Weekly notice of the template" } },
  menu: [{ href: "/template", label: { ja: "ひな型", en: "Template" }, needs: "template.read" }],
} as const satisfies ExternalManifest;

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { articleTools } from "../_articles/mcp";
import { ensureStarterArticles } from "../_articles/seed";
import type { ModuleServices } from "../server-types";

export const services: ModuleServices = {
  mcpTools: () => articleTools("library"),
  start: () => ensureStarterArticles("library"),
};

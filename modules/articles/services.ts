// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { ModuleServices } from "../server-types";
import { cancelBlogMailJob, performBlogMailJob } from "./blog-mail";
import { articleTools } from "./mcp";
import { ensureStarterArticles } from "./seed";

const mailingId = (payload: Record<string, unknown>) => String(payload.mailingId ?? "");

export const services: ModuleServices = {
  mcpTools: () => [...articleTools("blog"), ...articleTools("library")],
  jobs: {
    "blog-mail": {
      run: (payload) => performBlogMailJob(mailingId(payload)),
      cancel: (payload) => cancelBlogMailJob(mailingId(payload)),
    },
  },
  start: ensureStarterArticles,
};

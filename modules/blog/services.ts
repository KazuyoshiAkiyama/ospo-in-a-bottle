// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { ModuleServices } from "../server-types";
import { cancelBlogMailJob, performBlogMailJob } from "../_articles/blog-mail";
import { articleTools } from "../_articles/mcp";
import { ensureStarterArticles } from "../_articles/seed";

const mailingId = (payload: Record<string, unknown>) => String(payload.mailingId ?? "");

export const services: ModuleServices = {
  mcpTools: () => articleTools("blog"),
  jobs: {
    "blog-mail": {
      run: (payload) => performBlogMailJob(mailingId(payload)),
      cancel: (payload) => cancelBlogMailJob(mailingId(payload)),
    },
  },
  start: () => ensureStarterArticles("blog"),
};

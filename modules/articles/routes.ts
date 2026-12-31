// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { ModuleRoutes } from "../server-types";
import * as article from "./api/article";
import * as articles from "./api/articles";
import * as subscription from "./api/subscription";
import { unsubscribe } from "./api/unsubscribe";
import { articlePage } from "./pages/article";
import { editPage } from "./pages/edit";
import { listPage } from "./pages/list";
import { newPage } from "./pages/new";
import { unsubscribePage } from "./pages/unsubscribe";

export const routes: ModuleRoutes = {
  pages: {
    "/blog": listPage("blog"),
    "/blog/new": newPage("blog"),
    "/blog/:slug": articlePage("blog"),
    "/blog/:slug/edit": editPage("blog"),
    "/library": listPage("library"),
    "/library/new": newPage("library"),
    "/library/:slug": articlePage("library"),
    "/library/:slug/edit": editPage("library"),
  },
  api: {
    "/api/articles": articles,
    "/api/articles/:id": article,
    "/api/blog/subscription": subscription,
  },
  publicPages: { "/blog/unsubscribe": unsubscribePage },
  publicApi: { "/api/blog/unsubscribe": { POST: unsubscribe } },
};

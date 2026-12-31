// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { ModuleRoutes } from "../server-types";
import type { ArticleKind } from "./articles";
import * as article from "./api/article";
import * as articles from "./api/articles";
import { articlePage } from "./pages/article";
import { editPage } from "./pages/edit";
import { homeCard } from "./home-card";
import { listPage } from "./pages/list";
import { newPage } from "./pages/new";

export const articleRoutes = (kind: ArticleKind): ModuleRoutes => ({
  pages: {
    [`/${kind}`]: listPage(kind),
    [`/${kind}/new`]: newPage(kind),
    [`/${kind}/:slug`]: articlePage(kind),
    [`/${kind}/:slug/edit`]: editPage(kind),
  },
  api: { "/api/articles": articles, "/api/articles/:id": article },
  homeCard: { needs: `${kind}.read`, load: homeCard(kind) },
});

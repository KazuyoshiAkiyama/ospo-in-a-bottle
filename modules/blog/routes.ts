// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { articleRoutes } from "../_articles/routes";
import * as subscription from "../_articles/api/subscription";
import { unsubscribe } from "../_articles/api/unsubscribe";
import { unsubscribePage } from "../_articles/pages/unsubscribe";
import type { ModuleRoutes } from "../server-types";

const shared = articleRoutes("blog");

export const routes: ModuleRoutes = {
  ...shared,
  api: { ...shared.api, "/api/blog/subscription": subscription },
  publicPages: { "/blog/unsubscribe": unsubscribePage },
  publicApi: { "/api/blog/unsubscribe": { POST: unsubscribe } },
};

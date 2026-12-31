// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { ModuleId } from "./manifests";
import { routes as articles } from "./articles/routes";
import type { ModuleRoutes } from "./server-types";

export const moduleRoutes: Partial<Record<ModuleId, ModuleRoutes>> = { articles };

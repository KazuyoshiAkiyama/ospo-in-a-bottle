// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { ModuleId } from "./manifests";
import { services as articles } from "./articles/services";
import type { ModuleServices } from "./server-types";

export const moduleServices: Partial<Record<ModuleId, ModuleServices>> = { articles };

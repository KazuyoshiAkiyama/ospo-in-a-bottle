// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { ModuleId } from "./manifests";
import { services as blog } from "./blog/services";
import { services as library } from "./library/services";
import type { ModuleServices } from "./server-types";

export const moduleServices: Partial<Record<ModuleId, ModuleServices>> = { blog, library };

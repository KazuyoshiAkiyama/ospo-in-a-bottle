// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { builtin } from "./builtin";
import type { ModuleManifest } from "./types";

const all = [...builtin] as const;

export type ModuleId = (typeof all)[number]["id"];
export type ModuleFlags = Record<ModuleId, boolean>;
export const manifests: readonly (ModuleManifest & { id: ModuleId })[] = all;
export const ALL_MODULES = Object.fromEntries(manifests.map(({ id }) => [id, true])) as Readonly<ModuleFlags>;

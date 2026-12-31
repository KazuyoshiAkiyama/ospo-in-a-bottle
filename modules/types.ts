// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Locale } from "@/src/shared/locale";

export type ModuleManifest = {
  id: string;
  label: Record<Locale, string>;
  dependsOn: readonly string[];
  /** Pages and APIs below these paths answer 404 while the module is off. */
  paths: readonly string[];
};

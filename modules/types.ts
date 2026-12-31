// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Locale } from "@/src/shared/locale";

type Label = Record<Locale, string>;

export type ModuleCapability = { id: string; area: string; label: Label };

export type ModuleManifest = {
  id: string;
  label: Label;
  dependsOn: readonly string[];
  /** These paths, and everything below them, answer 404 while the module is off. */
  paths: readonly string[];
};

export type FolderManifest = ModuleManifest & {
  /** Patterns such as "/blog/:slug". One name stands for one part of the path. */
  pages: readonly string[];
  api: readonly string[];
  areas: readonly { id: string; label: Label }[];
  capabilities: readonly ModuleCapability[];
};

export type ExternalManifest = FolderManifest & {
  /** GitHub account of the person who maintains the module. */
  owner: string;
  /** English for the Japanese error messages of the module. */
  errors: Readonly<Record<string, string>>;
  menu: readonly { href: string; label: Label; needs: string }[];
};

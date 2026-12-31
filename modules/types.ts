// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Locale } from "@/src/shared/locale";

type Label = Record<Locale, string>;

export type ModuleCapability = { id: string; area: string; label: Label };

export type ModuleManifest = {
  id: string;
  label: Label;
  dependsOn: readonly string[];
  /** These paths, and everything below them, answer 404 while every module that lists them is off. */
  paths: readonly string[];
};

/** Raised when types.ts, server-types.ts, or a function that CONTRIBUTING.md names changes in a way that breaks modules. */
export const MODULE_API = 1;

export type FolderManifest = ModuleManifest & {
  api: typeof MODULE_API;
  /** Patterns such as "/blog/:slug". One name stands for one part of the path. */
  pages: readonly string[];
  apiRoutes: readonly string[];
  areas: readonly { id: string; label: Label }[];
  capabilities: readonly ModuleCapability[];
};

export type ExternalManifest = FolderManifest & {
  /** GitHub account of the person who maintains the module. */
  owner: string;
  errors: Readonly<Record<string, string>>;
  /** Titles by the kind of the notification. */
  notices: Readonly<Record<string, Label>>;
  menu: readonly { href: string; label: Label; needs: string }[];
};

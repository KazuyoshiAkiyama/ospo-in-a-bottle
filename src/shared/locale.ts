// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export type Locale = "ja" | "en";

export const LOCALE_COOKIE = "ospo_lang";

export function parseLocale(value: string | undefined | null): Locale {
  return value === "en" ? "en" : "ja";
}

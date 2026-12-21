// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Locale } from "./locale";

export type LocalizedText = string | { ja?: string; en?: string };

export function textOf(value: unknown, locale: Locale, fallback = ""): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const map = value as { ja?: unknown; en?: unknown };
    const preferred = map[locale];
    if (typeof preferred === "string" && preferred.trim()) return preferred;
    const other = locale === "ja" ? map.en : map.ja;
    if (typeof other === "string" && other.trim()) return other;
  }
  return fallback;
}

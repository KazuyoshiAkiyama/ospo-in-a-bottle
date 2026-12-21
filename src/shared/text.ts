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

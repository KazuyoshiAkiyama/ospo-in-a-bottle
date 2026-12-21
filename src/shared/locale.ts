export type Locale = "ja" | "en";

export const LOCALE_COOKIE = "ospo_lang";

export function parseLocale(value: string | undefined | null): Locale {
  return value === "en" ? "en" : "ja";
}

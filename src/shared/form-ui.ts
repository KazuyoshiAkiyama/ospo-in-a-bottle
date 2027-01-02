// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { currencyOptions } from "./currencies";
import type { Locale } from "./locale";
import { messages } from "./messages";
import { textOf } from "./text";

export type LocalizedFormView = {
  order: string[];
  fields: Record<
    string,
    {
      label: string;
      widget: string;
      placeholder?: string;
      help?: string;
      options?: { value: string; label: string }[];
      initial?: string;
      approvedOnly?: boolean;
      later?: "only" | "also";
      template?: string;
    }
  >;
};

export function localizeFormUi(
  ui: {
    order: string[];
    fields: Record<
      string,
      {
        label: unknown;
        widget: string;
        placeholder?: unknown;
        help?: unknown;
        options?: { value: string; label: unknown }[];
        initial?: string;
        approvedOnly?: boolean;
        later?: "only" | "also";
        template?: unknown;
      }
    >;
  },
  locale: Locale,
  homeCurrency = "JPY",
): LocalizedFormView {
  const fields: LocalizedFormView["fields"] = {};
  for (const key of ui.order) {
    const field = ui.fields[key];
    if (!field) continue;
    fields[key] = {
      label: textOf(field.label, locale, key),
      widget: field.widget,
      placeholder: field.placeholder ? textOf(field.placeholder, locale) : undefined,
      help: field.help ? textOf(field.help, locale) : undefined,
      options: field.widget === "currency" ? currencyOptions(locale) : field.options?.map((option) => ({ value: option.value, label: textOf(option.label, locale, option.value) })),
      initial: field.initial ?? (field.widget === "currency" ? homeCurrency : undefined),
      approvedOnly: field.approvedOnly,
      later: field.later,
      template: field.template ? textOf(field.template, locale) : undefined,
    };
  }
  return { order: ui.order, fields };
}

export function localizeDisplayValue(
  field: { widget?: string; options?: { value: string; label: unknown }[] } | undefined,
  shown: string,
  locale: Locale,
): string {
  if (locale !== "en" || !shown) return shown;
  const m = messages(locale);
  if (shown === "はい") return m.yesNo;
  if (shown === "いいえ") return m.noNo;
  const option = field?.options?.find((item) => textOf(item.label, "ja", item.value) === shown || item.value === shown);
  if (option) return textOf(option.label, locale, option.value);
  return shown;
}

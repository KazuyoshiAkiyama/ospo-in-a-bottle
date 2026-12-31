// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Locale } from "@/src/shared/locale";

export const TEXT = {
  ja: { title: "ひな型", weekly: "今週のひな型です。", empty: "まだ何もありません。", hello: (name: string) => `こんにちは、${name}さん` },
  en: { title: "Template", weekly: "This is the template of the week.", empty: "There is nothing yet.", hello: (name: string) => `Hello, ${name}` },
};

export const text = (locale: Locale) => TEXT[locale];

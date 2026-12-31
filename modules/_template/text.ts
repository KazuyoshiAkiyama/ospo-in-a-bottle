// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Locale } from "@/src/shared/locale";

const TEXT = {
  ja: { title: "ひな型", hello: (name: string) => `こんにちは、${name}さん` },
  en: { title: "Template", hello: (name: string) => `Hello, ${name}` },
};

export const text = (locale: Locale) => TEXT[locale];

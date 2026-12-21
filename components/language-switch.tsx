"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useEffect } from "react";
import { LOCALE_COOKIE, type Locale } from "@/src/shared/locale";
import { useLocale, useMessages } from "@/components/locale";

function writeLocale(next: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  try {
    localStorage.setItem(LOCALE_COOKIE, next);
  } catch {
    /* private mode */
  }
}

export function LanguageSwitch() {
  const locale = useLocale();
  const m = useMessages();

  useEffect(() => {
    try {
      const stored = localStorage.getItem(LOCALE_COOKIE);
      if ((stored === "ja" || stored === "en") && stored !== locale) {
        writeLocale(stored);
        window.location.reload();
      }
    } catch {
      /* private mode */
    }
  }, [locale]);

  function choose(next: Locale) {
    if (next === locale) return;
    writeLocale(next);
    window.location.reload();
  }

  return (
    <div className="lang" role="group" aria-label={m.language}>
      <button type="button" aria-pressed={locale === "ja"} onClick={() => choose("ja")}>
        JA
      </button>
      <button type="button" aria-pressed={locale === "en"} onClick={() => choose("en")}>
        EN
      </button>
    </div>
  );
}

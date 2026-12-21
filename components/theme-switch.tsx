"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { useMessages } from "@/components/locale";
import {
  THEME_COOKIE,
  nextThemePreference,
  parseThemePreference,
  resolveTheme,
  themeCookie,
  type ThemePreference,
} from "@/src/shared/theme";

function readPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_COOKIE);
    if (stored) return parseThemePreference(stored);
  } catch {
    /* private mode */
  }
  const match = document.cookie.match(/(?:^|; )ospo_theme=([^;]*)/);
  return parseThemePreference(match ? decodeURIComponent(match[1]) : "system");
}

function applyPreference(preference: ThemePreference) {
  const dark = resolveTheme(preference, window.matchMedia("(prefers-color-scheme: dark)").matches) === "dark";
  const theme = dark ? "dark" : "light";
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.themePref = preference;
  root.style.colorScheme = theme;
  document.cookie = themeCookie(preference);
  try {
    localStorage.setItem(THEME_COOKIE, preference);
  } catch {
    /* private mode */
  }
}

export function ThemeSwitch() {
  const m = useMessages();
  const [preference, setPreference] = useState<ThemePreference>("system");
  const [resolved, setResolved] = useState<"light" | "dark">("light");

  useEffect(() => {
    const sync = () => {
      const next = readPreference();
      applyPreference(next);
      setPreference(next);
      setResolved(resolveTheme(next, window.matchMedia("(prefers-color-scheme: dark)").matches));
    };
    sync();
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const label =
    preference === "system" ? m.themeSystem : preference === "light" ? m.themeLight : m.themeDark;
  const next = nextThemePreference(preference);
  const action = next === "system" ? m.themeToSystem : next === "light" ? m.themeToLight : m.themeToDark;

  return (
    <button
      type="button"
      className="theme-btn"
      aria-label={`${label}. ${action}`}
      title={`${label}. ${action}`}
      onClick={() => {
        const chosen = nextThemePreference(preference);
        applyPreference(chosen);
        setPreference(chosen);
        setResolved(resolveTheme(chosen, window.matchMedia("(prefers-color-scheme: dark)").matches));
      }}
    >
      <Icon name={resolved === "dark" ? "sun" : "moon"} />
    </button>
  );
}

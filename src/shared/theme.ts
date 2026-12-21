// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export const THEME_COOKIE = "ospo_theme";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export function parseThemePreference(value: string | undefined | null): ThemePreference {
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

export function resolveTheme(preference: ThemePreference, systemDark: boolean): ResolvedTheme {
  if (preference === "light" || preference === "dark") return preference;
  return systemDark ? "dark" : "light";
}

export function nextThemePreference(preference: ThemePreference): ThemePreference {
  if (preference === "system") return "light";
  if (preference === "light") return "dark";
  return "system";
}

export function themeCookie(preference: ThemePreference): string {
  return `${THEME_COOKIE}=${preference}; path=/; max-age=31536000; samesite=lax`;
}

export const THEME_BOOT = `(function(){try{var k=${JSON.stringify(THEME_COOKIE)};var stored=null;try{stored=localStorage.getItem(k)}catch(e){}var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([^;]*)/);var pref=stored||(m&&decodeURIComponent(m[1]))||"system";if(pref!=="light"&&pref!=="dark"&&pref!=="system")pref="system";var dark=pref==="dark"||(pref==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var theme=dark?"dark":"light";var root=document.documentElement;root.setAttribute("data-theme",theme);root.setAttribute("data-theme-pref",pref);root.style.colorScheme=theme;try{localStorage.setItem(k,pref)}catch(e){}if(!m||decodeURIComponent(m[1])!==pref){document.cookie=k+"="+pref+"; path=/; max-age=31536000; samesite=lax"}}catch(e){}})();`;

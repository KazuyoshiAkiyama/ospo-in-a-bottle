// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  THEME_BOOT,
  THEME_COOKIE,
  nextThemePreference,
  parseThemePreference,
  resolveTheme,
  themeCookie,
} from "../src/shared/theme";

test("テーマ設定は system を既定にし、明示した light と dark だけを残す", () => {
  assert.equal(parseThemePreference(undefined), "system");
  assert.equal(parseThemePreference(""), "system");
  assert.equal(parseThemePreference("sepia"), "system");
  assert.equal(parseThemePreference("light"), "light");
  assert.equal(parseThemePreference("dark"), "dark");
  assert.equal(parseThemePreference("system"), "system");
});

test("system は OS の配色に従い、明示したテーマは OS より優先する", () => {
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
  assert.equal(resolveTheme("light", true), "light");
  assert.equal(resolveTheme("dark", false), "dark");
});

test("テーマ切替は system、light、dark の順に回り、cookie に残る", () => {
  assert.equal(nextThemePreference("system"), "light");
  assert.equal(nextThemePreference("light"), "dark");
  assert.equal(nextThemePreference("dark"), "system");
  assert.equal(themeCookie("dark"), `${THEME_COOKIE}=dark; path=/; max-age=31536000; samesite=lax`);
  assert.equal(THEME_BOOT.includes(THEME_COOKIE), true);
  assert.equal(THEME_BOOT.includes("data-theme"), true);
  assert.equal(THEME_BOOT.includes("prefers-color-scheme: dark"), true);
  assert.equal(THEME_BOOT.includes("colorScheme"), true);
  assert.equal(THEME_BOOT.includes("localStorage"), true);
});

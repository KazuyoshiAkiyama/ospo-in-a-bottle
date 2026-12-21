// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { cookies } from "next/headers";
import { parseThemePreference, type ThemePreference } from "../shared/theme";

export async function getThemePreference(): Promise<ThemePreference> {
  try {
    const jar = await cookies();
    return parseThemePreference(jar.get("ospo_theme")?.value);
  } catch {
    return "system";
  }
}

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

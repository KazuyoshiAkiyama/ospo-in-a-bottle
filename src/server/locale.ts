import { cookies } from "next/headers";
import { LOCALE_COOKIE, parseLocale, type Locale } from "../shared/locale";

export async function getLocale(): Promise<Locale> {
  try {
    const jar = await cookies();
    return parseLocale(jar.get(LOCALE_COOKIE)?.value);
  } catch {
    return "ja";
  }
}

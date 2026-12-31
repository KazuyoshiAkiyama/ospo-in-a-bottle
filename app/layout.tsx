// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Metadata } from "next";
import { LocaleProvider } from "@/components/locale";
import { Shell } from "@/components/shell";
import { getLocale } from "@/src/server/locale";
import { getOptionalActor } from "@/src/server/page-actor";
import { accentCss, loadSite } from "@/src/server/site";
import { getThemePreference } from "@/src/server/theme";
import { messages } from "@/src/shared/messages";
import { THEME_BOOT } from "@/src/shared/theme";
import type { Actor } from "@/src/server/types";
import "./globals.css";
import "./events-board.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const site = loadSite();
  const locale = await getLocale();
  return {
    title: site.name[locale],
    description: site.tagline[locale],
    robots: { index: false, follow: false },
    icons: {
      icon: [
        { url: "/icon.svg", type: "image/svg+xml" },
        { url: "/favicon.ico", sizes: "any" },
      ],
      apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const themePreference = await getThemePreference();
  const m = messages(locale);
  const css = accentCss(loadSite());
  let actor: Actor | null = null;
  let failed = false;
  try {
    actor = await getOptionalActor();
  } catch (error) {
    failed = true;
    console.error(error instanceof Error ? error.message : "layout failed");
  }
  return (
    <html
      lang={locale}
      data-theme={themePreference === "system" ? undefined : themePreference}
      data-theme-pref={themePreference}
      suppressHydrationWarning
    >
      <head>
        {css ? <style dangerouslySetInnerHTML={{ __html: css }} /> : null}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>
        <LocaleProvider locale={locale}>
          {failed ? <p>{m.errorTitle}</p> : actor ? <Shell actor={actor}>{children}</Shell> : children}
        </LocaleProvider>
      </body>
    </html>
  );
}

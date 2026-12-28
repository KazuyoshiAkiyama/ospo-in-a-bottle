// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Metadata } from "next";
import { DemoShell } from "@/src/demo/shell";
import { DemoProvider } from "@/src/demo/store";
import { THEME_BOOT } from "@/src/shared/theme";
import "@/app/globals.css";
import "@/app/events-board.css";

const BASE = "/ospo-in-a-bottle/demo";

export const metadata: Metadata = {
  title: "OSPO in a Bottle — Demo",
  description: "Interactive browser demo of OSPO in a Bottle",
  icons: {
    icon: [
      { url: BASE + "/icon.svg", type: "image/svg+xml" },
      { url: BASE + "/favicon.ico", sizes: "any" },
    ],
    apple: [{ url: BASE + "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function DemoRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme-pref="system" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>
        <DemoProvider>
          <DemoShell>{children}</DemoShell>
        </DemoProvider>
      </body>
    </html>
  );
}

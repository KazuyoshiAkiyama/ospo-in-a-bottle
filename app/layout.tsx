import type { Metadata } from "next";
import { LocaleProvider } from "@/components/locale";
import { Shell } from "@/components/shell";
import { getLocale } from "@/src/server/locale";
import { getOptionalActor } from "@/src/server/page-actor";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "OSPO in a Bottle",
  description: "Open source requests and approvals",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const actor = await getOptionalActor();
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body>
        <LocaleProvider locale={locale}>
          {actor ? <Shell actor={actor}>{children}</Shell> : children}
        </LocaleProvider>
      </body>
    </html>
  );
}

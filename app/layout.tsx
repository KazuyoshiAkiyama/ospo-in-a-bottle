import type { Metadata } from "next";
import { LocaleProvider } from "@/components/locale";
import { Shell } from "@/components/shell";
import { getLocale } from "@/src/server/locale";
import { getOptionalActor } from "@/src/server/page-actor";
import { messages } from "@/src/shared/messages";
import type { Actor } from "@/src/server/types";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "OSPO in a Bottle",
  description: "Open source requests and approvals",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const m = messages(locale);
  let actor: Actor | null = null;
  let failed = false;
  try {
    actor = await getOptionalActor();
  } catch (error) {
    failed = true;
    console.error(error instanceof Error ? error.message : "layout failed");
  }
  return (
    <html lang={locale}>
      <body>
        <LocaleProvider locale={locale}>
          {failed ? <p>{m.errorTitle}</p> : actor ? <Shell actor={actor}>{children}</Shell> : children}
        </LocaleProvider>
      </body>
    </html>
  );
}

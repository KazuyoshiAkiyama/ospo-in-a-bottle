import type { Metadata } from "next";
import { Shell } from "@/components/shell";
import { getOptionalActor } from "@/src/server/page-actor";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "OSPO in a Bottle",
  description: "オープンソースの申請と承認",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const actor = await getOptionalActor();
  return (
    <html lang="ja">
      <body>
        {actor ? <Shell actor={actor}>{children}</Shell> : children}
      </body>
    </html>
  );
}

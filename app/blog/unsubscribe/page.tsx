// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { notFound } from "next/navigation";
import { unsubscribeByToken } from "@/src/server/blog-mail";
import { featureEnabled } from "@/src/server/features";
import { getLocale } from "@/src/server/locale";
import { messages } from "@/src/shared/messages";

export const dynamic = "force-dynamic";

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!featureEnabled("blog")) notFound();
  const locale = await getLocale();
  const m = messages(locale);
  const raw = (await searchParams).token;
  const token = typeof raw === "string" ? raw : "";
  const done = token ? await unsubscribeByToken(token) : false;
  return (
    <section className="card content-unsubscribe">
      <h1>{m.contentUnsubscribeTitle}</h1>
      <p className={done ? undefined : "muted"}>{done ? m.contentUnsubscribeDone : m.contentUnsubscribeInvalid}</p>
      <Link href="/account">{m.navAccount}</Link>
    </section>
  );
}

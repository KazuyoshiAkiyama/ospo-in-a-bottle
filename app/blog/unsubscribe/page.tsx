// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { notFound } from "next/navigation";
import { subscriptionByToken } from "@/src/server/blog-mail";
import { moduleEnabled } from "@/src/server/modules";
import { getLocale } from "@/src/server/locale";
import { messages } from "@/src/shared/messages";

export const dynamic = "force-dynamic";

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!moduleEnabled("articles")) notFound();
  const locale = await getLocale();
  const m = messages(locale);
  const raw = (await searchParams).token;
  const token = typeof raw === "string" ? raw : "";
  const subscription = await subscriptionByToken(token);
  return (
    <section className="card content-unsubscribe">
      <h1>{m.contentUnsubscribeTitle}</h1>
      {subscription === "subscribed" ? (
        <form className="stack" method="post" action="/api/blog/unsubscribe">
          <p>{m.contentUnsubscribeAsk}</p>
          <input type="hidden" name="token" value={token} />
          <button className="btn primary" type="submit">
            {m.contentUnsubscribeConfirm}
          </button>
        </form>
      ) : (
        <p className={subscription ? undefined : "muted"}>{subscription ? m.contentUnsubscribeDone : m.contentUnsubscribeInvalid}</p>
      )}
      <Link href="/account">{m.navAccount}</Link>
    </section>
  );
}

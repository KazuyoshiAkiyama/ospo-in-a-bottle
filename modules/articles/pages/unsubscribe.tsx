// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import type { PublicPageProps } from "@/modules/server-types";
import { subscriptionByToken } from "../blog-mail";
import { messages } from "@/src/shared/messages";

export async function unsubscribePage({ locale, searchParams }: PublicPageProps) {
  const m = messages(locale);
  const raw = searchParams.token;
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

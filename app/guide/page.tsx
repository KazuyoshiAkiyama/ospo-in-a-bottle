// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { guidePages } from "@/src/server/guide";
import { getLocale } from "@/src/server/locale";
import { renderMarkdown } from "@/src/server/markdown";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { messages } from "@/src/shared/messages";

export default async function GuideIndexPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    await requireActor();
    const m = messages(locale);
    const pages = guidePages(locale);
    const index = pages.find((page) => page.slug === "index");
    return (
      <>
        <h1>{index?.title ?? m.navGuide}</h1>
        {index ? <div className="article-body" style={{ marginTop: 16 }} lang={index.language} dangerouslySetInnerHTML={{ __html: renderMarkdown(index.body) }} /> : null}
        <div className="choices" style={{ marginTop: 20 }}>
          {pages
            .filter((page) => page !== index)
            .map((page) => (
              <Link key={page.slug} className="choice" href={`/guide/${page.slug}`} lang={page.language}>
                <strong>{page.title}</strong>
              </Link>
            ))}
        </div>
        <p style={{ marginTop: 24 }}>
          <Link className="btn primary" href="/tickets/new">
            {m.taskAsk}
          </Link>
        </p>
      </>
    );
  });
}

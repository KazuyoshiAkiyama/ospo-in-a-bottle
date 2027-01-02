// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import type { ModuleId } from "@/modules/manifests";
import { notFound } from "next/navigation";
import { guidePages } from "@/src/server/guide";
import { getLocale } from "@/src/server/locale";
import { renderMarkdown } from "@/src/server/markdown";
import { moduleEnabled } from "@/src/server/modules";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { messages, type Messages } from "@/src/shared/messages";

const NEXT: Record<string, { module: ModuleId; href: string; label: (m: Messages) => string }> = {
  contribute: { module: "requests", href: "/applications/new?type=contribution", label: (m) => m.guideContribute },
  publish: { module: "requests", href: "/applications/new?type=publication", label: (m) => m.guidePublish },
  events: { module: "events", href: "/events", label: (m) => m.guideEvents },
};

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const locale = await getLocale();
  const { slug } = await params;
  return guardedPage(locale, async () => {
    await requireActor();
    const m = messages(locale);
    const page = guidePages(locale).find((item) => item.slug === slug);
    if (!page || slug === "index") notFound();
    const step = NEXT[slug];
    const next = step && moduleEnabled(step.module) ? step : null;
    return (
      <>
        <p className="eyebrow">
          <Link href="/guide">{m.navGuide}</Link>
        </p>
        <h1 lang={page.language}>{page.title}</h1>
        {page.language === locale ? null : <p className="muted">{m.guideOtherLanguage}</p>}
        <div className="article-body" style={{ marginTop: 16 }} lang={page.language} dangerouslySetInnerHTML={{ __html: renderMarkdown(page.body) }} />
        <div className="row" style={{ marginTop: 24 }}>
          {next ? (
            <Link className="btn primary" href={next.href}>
              {next.label(m)}
            </Link>
          ) : null}
          <Link className={next ? "btn" : "btn primary"} href="/tickets/new">
            {m.taskAsk}
          </Link>
        </div>
      </>
    );
  });
}

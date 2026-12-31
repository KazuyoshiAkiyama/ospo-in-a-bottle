"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import type { Locale } from "@/src/shared/locale";
import { routeText, translateError } from "@/src/shared/messages";
import { noticeText, type NoticeCondition, type RoutePreview } from "@/src/shared/notice";

export type RouteCheckState = { preview: RoutePreview | null; failed: boolean };

export type LoadPreview = (request: string, signal: AbortSignal) => Promise<RoutePreview>;

const fetchPreview: LoadPreview = async (body, signal) => {
  const response = await fetch("/api/applications/preview", { method: "POST", headers: { "content-type": "application/json" }, body, signal });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as RoutePreview;
};

/** `request` is the JSON body for the preview, so that the check runs again only when its text changes. */
export function useRoutePreview(request: string, load = fetchPreview): RouteCheckState {
  const [state, setState] = useState<RouteCheckState>({ preview: null, failed: false });
  useEffect(() => {
    const control = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const preview = await load(request, control.signal);
        if (!control.signal.aborted) setState({ preview, failed: false });
      } catch {
        if (!control.signal.aborted) setState({ preview: null, failed: true });
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [request, load]);
  return state;
}

export function NoticeConditions({ conditions, locale }: { conditions: NoticeCondition[]; locale: Locale }) {
  const t = noticeText(locale);
  return (
    <ul className="conditions">
      {conditions.map(({ key, ok, match, scope, href }) => (
        <li key={key}>
          <Icon name={ok ? "check" : "warning"} />
          <div>
            <strong>{t[key]}</strong> <span className="muted state">{ok ? t.met : t.unmet}</span>
            {scope ? <p className="muted">{t.scopeNote(scope)}</p> : null}
            {ok ? null : <p className="muted">{key === "project" ? t.match[match ?? "no_url"] : t.lack[key]}</p>}
            {!ok && href && key in t.open ? <Link href={href} target="_blank">{t.open[key as keyof typeof t.open]}</Link> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The result alone, kept in view on narrow screens. RouteCheck below the fields announces it to screen readers. */
export function RouteLine({ preview, locale }: RouteCheckState & { locale: Locale }) {
  const t = noticeText(locale);
  if (!preview) return null;
  return (
    <p className="route-line" aria-hidden="true">
      {preview.blocked ? t.blocked : preview.judgment.allowed ? t.allowed : t.needed}
    </p>
  );
}

export function RouteCheck({ preview, failed, locale }: RouteCheckState & { locale: Locale }) {
  const t = noticeText(locale);
  const judgment = preview?.judgment;
  return (
    <section className="route-check" aria-label={t.title}>
      <h2>{t.title}</h2>
      <div role="status">
        {!preview ? <p className="muted">{failed ? t.failed : t.checking}</p> : null}
        {preview?.blocked ? (
          <p>
            <strong>{t.blocked}</strong> {translateError(preview.blocked.message, locale)}{" "}
            {preview.blocked.href ? <Link href={preview.blocked.href} target="_blank">{t.takeTraining}</Link> : null}
          </p>
        ) : null}
        {preview && !preview.blocked ? <p><strong>{judgment?.allowed ? t.allowed : t.needed}</strong></p> : null}
      </div>
      {preview && !preview.blocked ? (
        <>
          <p className="muted">{routeText(preview.policy, locale)}</p>
          {judgment?.sentBack ? <p className="muted">{t.sentBack}</p> : null}
          {judgment?.offered && !judgment.allowed ? <p className="muted">{t.canSimplify}</p> : null}
          {judgment?.offered ? <NoticeConditions conditions={judgment.conditions} locale={locale} /> : null}
        </>
      ) : null}
    </section>
  );
}

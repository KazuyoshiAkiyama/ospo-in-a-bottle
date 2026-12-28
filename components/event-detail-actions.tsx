"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BoardGlyph } from "@/components/event-board";
import { useLocale } from "@/components/locale";
import { eventMessages } from "@/src/shared/event-messages";
import { translateError } from "@/src/shared/messages";

export function EventRequestButtons({
  eventId,
  canApply,
  cfpEnabled,
  cfpDraftId,
  attendanceId,
  talkId,
}: {
  eventId: string;
  canApply: boolean;
  cfpEnabled: boolean;
  cfpDraftId: string | null;
  attendanceId: string | null;
  talkId: string | null;
}) {
  const router = useRouter();
  const locale = useLocale();
  const m = eventMessages(locale);
  const [pending, setPending] = useState("");
  const [message, setMessage] = useState("");

  async function start(type: "event_attendance" | "event_talk") {
    setPending(type);
    setMessage("");
    const response = await fetch("/api/events/draft", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ eventId, type }),
    });
    const body = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
    setPending("");
    if (!response.ok || !body.id) {
      setMessage(translateError(body.error ?? m.saveFailed, locale));
      return;
    }
    router.push(`/applications/${body.id}`);
  }

  async function openCfp() {
    if (cfpDraftId) {
      router.push(`/cfp/${cfpDraftId}`);
      return;
    }
    setPending("cfp");
    setMessage("");
    const response = await fetch("/api/cfp/drafts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ eventId }),
    });
    const body = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
    setPending("");
    if (!response.ok || !body.id) {
      setMessage(translateError(body.error ?? m.saveFailed, locale));
      return;
    }
    router.push(`/cfp/${body.id}`);
  }

  if (!canApply && !(cfpEnabled && cfpDraftId)) return null;
  return (
    <>
      <div className="ev-actions">
        {canApply ? (
          attendanceId ? (
            <Link className="ev-action" href={`/applications/${attendanceId}`}>
              <BoardGlyph name="ticket" />
              <strong>{m.openRequest}</strong>
              <small>{m.attend}</small>
            </Link>
          ) : (
            <button className="ev-action" type="button" disabled={Boolean(pending)} onClick={() => void start("event_attendance")}>
              <BoardGlyph name="ticket" />
              <strong>{m.attend}</strong>
            </button>
          )
        ) : null}
        {canApply ? (
          talkId ? (
            <Link className="ev-action" href={`/applications/${talkId}`}>
              <BoardGlyph name="mic" />
              <strong>{m.openRequest}</strong>
              <small>{m.talk}</small>
            </Link>
          ) : (
            <button className="ev-action" type="button" disabled={Boolean(pending)} onClick={() => void start("event_talk")}>
              <BoardGlyph name="mic" />
              <strong>{m.talk}</strong>
            </button>
          )
        ) : null}
        {cfpEnabled && (canApply || cfpDraftId) ? (
          <button className="ev-action" type="button" disabled={Boolean(pending)} onClick={() => void openCfp()}>
            <BoardGlyph name="cfp" />
            <strong>{m.cfpHelp}</strong>
          </button>
        ) : null}
      </div>
      {message ? <p className="error">{message}</p> : null}
    </>
  );
}

export function EventCatalogSettings({
  eventId,
  format,
  cfpUrl,
  cfpDeadline,
  endsOn,
  limits,
}: {
  eventId: string;
  format: string;
  cfpUrl: string;
  cfpDeadline: string;
  endsOn: string;
  limits: { title: number; abstract: number; bio: number };
}) {
  const router = useRouter();
  const locale = useLocale();
  const m = eventMessages(locale);
  const [form, setForm] = useState({ format, cfpUrl, cfpDeadline, endsOn, title: String(limits.title), abstract: String(limits.abstract), bio: String(limits.bio) });
  const [message, setMessage] = useState("");
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    const response = await fetch("/api/events/catalog", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        eventId,
        format: form.format,
        cfpUrl: form.cfpUrl,
        cfpDeadline: form.cfpDeadline,
        endsOn: form.endsOn,
        limits: { title: form.title, abstract: form.abstract, bio: form.bio },
      }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      setMessage(translateError(body.error ?? m.saveFailed, locale));
      return;
    }
    setMessage(m.saved);
    router.refresh();
  }

  return (
    <details className="card" style={{ marginTop: 16 }}>
      <summary className="ev-section-title" style={{ cursor: "pointer", fontSize: "var(--text-headline)" }}>{m.catalogSettings}</summary>
      <form className="stack" style={{ marginTop: 12 }} onSubmit={save}>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="evFormat">{m.format}</label>
            <select id="evFormat" value={form.format} onChange={set("format")}>
              <option value="">–</option>
              <option value="onsite">{m.onsite}</option>
              <option value="online">{m.online}</option>
              <option value="hybrid">{m.hybrid}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="evEnds">{m.endsOn}</label>
            <input id="evEnds" type="date" value={form.endsOn} onChange={set("endsOn")} />
          </div>
          <div className="field">
            <label htmlFor="evCfpUrl">{m.cfpUrl}</label>
            <input id="evCfpUrl" value={form.cfpUrl} placeholder="https://" onChange={set("cfpUrl")} />
          </div>
          <div className="field">
            <label htmlFor="evCfpDeadline">{m.cfpDeadline}</label>
            <input id="evCfpDeadline" type="date" value={form.cfpDeadline} onChange={set("cfpDeadline")} />
          </div>
          <div className="field">
            <label htmlFor="evLimTitle">{m.limitTitle}</label>
            <input id="evLimTitle" type="number" min={1} value={form.title} onChange={set("title")} />
          </div>
          <div className="field">
            <label htmlFor="evLimAbstract">{m.limitAbstract}</label>
            <input id="evLimAbstract" type="number" min={1} value={form.abstract} onChange={set("abstract")} />
          </div>
          <div className="field">
            <label htmlFor="evLimBio">{m.limitBio}</label>
            <input id="evLimBio" type="number" min={1} value={form.bio} onChange={set("bio")} />
          </div>
        </div>
        {message ? <p className={message === m.saved ? "muted" : "error"}>{message}</p> : null}
        <div className="form-actions">
          <button className="btn primary" type="submit">{m.save}</button>
        </div>
      </form>
    </details>
  );
}

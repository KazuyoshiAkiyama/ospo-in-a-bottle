"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLocale, useMessages } from "@/components/locale";
import { translateError } from "@/src/shared/messages";

async function post(url: string, body: unknown): Promise<{ ok: boolean; error?: string; id?: string }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as { error?: string; id?: string };
  return { ok: response.ok, error: payload.error, id: payload.id };
}

export function EventRecommendForm({ publish }: { publish: boolean }) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [location, setLocation] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const result = await post("/api/events", { title, url, startsOn, location });
    setPending(false);
    if (!result.ok || !result.id) {
      setMessage(translateError(result.error ?? m.saveFailed, locale));
      return;
    }
    router.push(`/events/${result.id}`);
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>{publish ? m.eventPublish : m.eventRecommend}</h2>
      <div className="field">
        <label htmlFor="eventTitle">{m.eventName}</label>
        <input id="eventTitle" value={title} onChange={(event) => setTitle(event.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="eventUrl">URL</label>
        <input id="eventUrl" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://" required />
      </div>
      <div className="field">
        <label htmlFor="eventStarts">{m.date}</label>
        <input id="eventStarts" type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="eventLocation">{m.location}</label>
        <input id="eventLocation" value={location} onChange={(event) => setLocation(event.target.value)} />
      </div>
      {message ? <p className="error">{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        {publish ? m.publish : m.recommend}
      </button>
    </form>
  );
}

export function EventActions({ eventId, status }: { eventId: string; status: string }) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function run(action: string) {
    setPending(true);
    setMessage("");
    const result = await post(`/api/events/${eventId}`, { action });
    setPending(false);
    if (!result.ok) {
      setMessage(translateError(result.error ?? m.actionFailed, locale));
      return;
    }
    router.refresh();
  }

  return (
    <div className="form-actions">
      {status === "candidate" ? (
        <>
          <button className="btn primary" type="button" disabled={pending} onClick={() => void run("publish")}>
            {m.publish}
          </button>
          <button className="btn" type="button" disabled={pending} onClick={() => void run("reject")}>
            {m.rejectEvent}
          </button>
        </>
      ) : null}
      {status === "published" ? (
        <button className="btn" type="button" disabled={pending} onClick={() => void run("archive")}>
          {m.archiveEvent}
        </button>
      ) : null}
      {message ? <p className="error">{message}</p> : null}
    </div>
  );
}

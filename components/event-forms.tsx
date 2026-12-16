"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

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
      setMessage(result.error ?? "保存できませんでした");
      return;
    }
    router.push(`/events/${result.id}`);
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>{publish ? "イベントを公開" : "イベントを推薦"}</h2>
      <div className="field">
        <label htmlFor="eventTitle">イベント名</label>
        <input id="eventTitle" value={title} onChange={(event) => setTitle(event.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="eventUrl">URL</label>
        <input id="eventUrl" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://" required />
      </div>
      <div className="field">
        <label htmlFor="eventStarts">開催日</label>
        <input id="eventStarts" type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="eventLocation">場所</label>
        <input id="eventLocation" value={location} onChange={(event) => setLocation(event.target.value)} />
      </div>
      {message ? <p className="error">{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        {publish ? "公開する" : "推薦する"}
      </button>
    </form>
  );
}

export function EventActions({ eventId, status }: { eventId: string; status: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function run(action: string) {
    setPending(true);
    setMessage("");
    const result = await post(`/api/events/${eventId}`, { action });
    setPending(false);
    if (!result.ok) {
      setMessage(result.error ?? "操作できませんでした");
      return;
    }
    router.refresh();
  }

  return (
    <div className="form-actions">
      {status === "candidate" ? (
        <>
          <button className="btn primary" type="button" disabled={pending} onClick={() => void run("publish")}>
            公開する
          </button>
          <button className="btn" type="button" disabled={pending} onClick={() => void run("reject")}>
            不採用
          </button>
        </>
      ) : null}
      {status === "published" ? (
        <button className="btn" type="button" disabled={pending} onClick={() => void run("archive")}>
          終了にする
        </button>
      ) : null}
      {message ? <p className="error">{message}</p> : null}
    </div>
  );
}

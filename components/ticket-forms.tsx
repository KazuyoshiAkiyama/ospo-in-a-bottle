"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLocale, useMessages } from "@/components/locale";
import { ticketTargetLabel, translateError } from "@/src/shared/messages";

async function post(url: string, body: unknown): Promise<{ ok: boolean; error?: string; id?: string; targetUrl?: string }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as { error?: string; id?: string; targetUrl?: string };
  return { ok: response.ok, error: payload.error, id: payload.id, targetUrl: payload.targetUrl };
}

export function TicketForm({ categories }: { categories: { id: string; label: string; example: string }[] }) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [relatedRepoUrl, setRelatedRepoUrl] = useState("");
  const [category, setCategory] = useState(categories[0]?.id ?? "other");
  const example = categories.find((item) => item.id === category)?.example ?? "";
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const result = await post("/api/tickets", { title, body, relatedRepoUrl, category });
    setPending(false);
    if (!result.ok || !result.id) {
      setMessage(translateError(result.error ?? m.createFailed, locale));
      return;
    }
    router.push(`/tickets/${result.id}`);
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>{m.createTicket}</h2>
      <div className="field">
        <label htmlFor="ticketCategory">{m.inquiryCategory}</label>
        <select id="ticketCategory" value={category} onChange={(event) => setCategory(event.target.value)}>
          {categories.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="ticketTitle">{m.title}</label>
        <input id="ticketTitle" value={title} onChange={(event) => setTitle(event.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="ticketBody">{m.body}</label>
        <textarea id="ticketBody" value={body} placeholder={example} onChange={(event) => setBody(event.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="ticketRepo">{m.relatedRepo}</label>
        <input id="ticketRepo" value={relatedRepoUrl} onChange={(event) => setRelatedRepoUrl(event.target.value)} placeholder="https://" />
      </div>
      {message ? <p className="error">{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        {m.send}
      </button>
    </form>
  );
}

export function TicketActions({
  ticketId,
  status,
  targets,
}: {
  ticketId: string;
  status: string;
  targets: { id: string; label: string; enabled: boolean }[];
}) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [answer, setAnswer] = useState("");
  const [target, setTarget] = useState(targets.find((item) => item.enabled)?.id ?? "");
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(false);
  const [pending, setPending] = useState(false);

  async function run(action: string, extra: Record<string, string> = {}) {
    setPending(true);
    setMessage("");
    setOk(false);
    const result = await post(`/api/tickets/${ticketId}`, { action, ...extra });
    setPending(false);
    if (!result.ok) {
      setMessage(translateError(result.error ?? m.updateFailed, locale));
      return;
    }
    if (result.targetUrl) {
      router.push(result.targetUrl);
      return;
    }
    setOk(true);
    setMessage(m.updatedOk);
    router.refresh();
  }

  return (
    <div className="card stack">
      <h2>{m.handle}</h2>
      {status === "new" || status === "in_progress" ? (
        <>
          <button className="btn" type="button" disabled={pending} onClick={() => run("assign")}>
            {m.assign}
          </button>
          <div className="field">
            <label htmlFor="ticketAnswer">{m.answer}</label>
            <textarea id="ticketAnswer" value={answer} onChange={(event) => setAnswer(event.target.value)} />
          </div>
          <button className="btn primary" type="button" disabled={pending} onClick={() => run("answer", { answer })}>
            {m.answerAction}
          </button>
          {targets.length > 0 ? (
            <>
              <div className="field">
                <label htmlFor="ticketTarget">{m.convertTo}</label>
                <select id="ticketTarget" value={target} onChange={(event) => setTarget(event.target.value)}>
                  {targets.map((item) => (
                    <option key={item.id} value={item.id} disabled={!item.enabled}>
                      {ticketTargetLabel(item.id, locale)}
                      {item.enabled ? "" : ` (${m.unsupported})`}
                    </option>
                  ))}
                </select>
              </div>
              <button className="btn primary" type="button" disabled={pending || !target} onClick={() => run("convert", { targetWorkflow: target })}>
                {m.convert}
              </button>
            </>
          ) : null}
        </>
      ) : null}
      {status === "answered" || status === "converted" ? (
        <button className="btn" type="button" disabled={pending} onClick={() => run("close")}>
          {m.closeTicket}
        </button>
      ) : null}
      {message ? <p className={ok ? "muted" : "error"}>{message}</p> : null}
    </div>
  );
}

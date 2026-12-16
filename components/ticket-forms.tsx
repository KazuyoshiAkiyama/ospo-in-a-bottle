"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

async function post(url: string, body: unknown): Promise<{ ok: boolean; error?: string; id?: string; targetUrl?: string }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as { error?: string; id?: string; targetUrl?: string };
  return { ok: response.ok, error: payload.error, id: payload.id, targetUrl: payload.targetUrl };
}

export function TicketForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [relatedRepoUrl, setRelatedRepoUrl] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const result = await post("/api/tickets", { title, body, relatedRepoUrl });
    setPending(false);
    if (!result.ok || !result.id) {
      setMessage(result.error ?? "作成できませんでした");
      return;
    }
    router.push(`/tickets/${result.id}`);
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>問い合わせを作成</h2>
      <div className="field">
        <label htmlFor="ticketTitle">件名</label>
        <input id="ticketTitle" value={title} onChange={(event) => setTitle(event.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="ticketBody">内容</label>
        <textarea id="ticketBody" value={body} onChange={(event) => setBody(event.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="ticketRepo">関連するリポジトリURL</label>
        <input id="ticketRepo" value={relatedRepoUrl} onChange={(event) => setRelatedRepoUrl(event.target.value)} placeholder="https://" />
      </div>
      {message ? <p className="error">{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        送信する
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
  const [answer, setAnswer] = useState("");
  const [target, setTarget] = useState(targets.find((item) => item.enabled)?.id ?? "");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function run(action: string, extra: Record<string, string> = {}) {
    setPending(true);
    setMessage("");
    const result = await post(`/api/tickets/${ticketId}`, { action, ...extra });
    setPending(false);
    if (!result.ok) {
      setMessage(result.error ?? "更新できませんでした");
      return;
    }
    if (result.targetUrl) {
      router.push(result.targetUrl);
      return;
    }
    setMessage("更新しました");
    router.refresh();
  }

  return (
    <div className="card stack">
      <h2>対応</h2>
      {status === "new" || status === "in_progress" ? (
        <>
          <button className="btn" type="button" disabled={pending} onClick={() => run("assign")}>
            担当する
          </button>
          <div className="field">
            <label htmlFor="ticketAnswer">回答</label>
            <textarea id="ticketAnswer" value={answer} onChange={(event) => setAnswer(event.target.value)} />
          </div>
          <button className="btn primary" type="button" disabled={pending} onClick={() => run("answer", { answer })}>
            回答する
          </button>
          <div className="field">
            <label htmlFor="ticketTarget">申請へ変換</label>
            <select id="ticketTarget" value={target} onChange={(event) => setTarget(event.target.value)}>
              {targets.map((item) => (
                <option key={item.id} value={item.id} disabled={!item.enabled}>
                  {item.label}
                  {item.enabled ? "" : "（未対応）"}
                </option>
              ))}
            </select>
          </div>
          <button className="btn primary" type="button" disabled={pending || !target} onClick={() => run("convert", { targetWorkflow: target })}>
            変換する
          </button>
        </>
      ) : null}
      {status === "answered" || status === "converted" ? (
        <button className="btn" type="button" disabled={pending} onClick={() => run("close")}>
          クローズする
        </button>
      ) : null}
      {message ? <p className={message === "更新しました" ? "muted" : "error"}>{message}</p> : null}
    </div>
  );
}

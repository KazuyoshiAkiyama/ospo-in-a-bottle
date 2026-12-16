"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Action = { action: "approve" | "send_back" | "reject"; label: string; comment: "required" | "optional" };

export function DecisionBar({ id, lockVersion, actions }: { id: string; lockVersion: number; actions: Action[] }) {
  const router = useRouter();
  const [comment, setComment] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const needsComment = actions.some((item) => item.comment === "required");

  async function run(action: Action["action"]) {
    const chosen = actions.find((item) => item.action === action);
    if (chosen?.comment === "required" && comment.trim().length === 0) {
      setMessage("コメントを記入してください");
      return;
    }
    setPending(true);
    setMessage("");
    const response = await fetch(`/api/applications/${id}/transition`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, comment, lockVersion }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string; warning?: string };
    setPending(false);
    if (!response.ok) {
      setMessage(body.error ?? "操作できませんでした");
      return;
    }
    setComment("");
    if (body.warning) setMessage(body.warning);
    router.refresh();
  }

  return (
    <section className="card decision-box">
      <h2>判断</h2>
      <div className="field">
        <label htmlFor="comment">{needsComment ? "コメント（差戻しと却下は必須）" : "コメント（任意）"}</label>
        <textarea id="comment" value={comment} maxLength={1000} onChange={(event) => setComment(event.target.value)} />
      </div>
      {message ? <p className={message.startsWith("デモモード") ? "banner" : "error"}>{message}</p> : null}
      <div className="decision">
        {actions.map((item) => (
          <button
            key={item.action}
            className={item.action === "approve" ? "btn primary" : item.action === "reject" ? "btn danger" : "btn"}
            type="button"
            disabled={pending}
            onClick={() => void run(item.action)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </section>
  );
}

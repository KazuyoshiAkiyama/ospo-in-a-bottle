"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function InsightRefresh({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function refresh() {
    setPending(true);
    setMessage("");
    const response = await fetch(`/api/projects/${projectId}/insight`, { method: "POST" });
    const body = (await response.json().catch(() => ({}))) as { error?: string; failed?: boolean };
    setPending(false);
    if (!response.ok) {
      setMessage(body.error ?? "更新できませんでした");
      return;
    }
    setMessage(body.failed ? body.error || "取得を後で再試行します" : "指標を更新しました");
    router.refresh();
  }

  return (
    <div className="stack">
      {message ? <p className={message === "指標を更新しました" ? "muted" : "error"}>{message}</p> : null}
      <button className="btn" type="button" disabled={pending} onClick={() => void refresh()}>
        指標を更新
      </button>
    </div>
  );
}

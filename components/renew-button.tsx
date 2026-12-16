"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function RenewButton({ id }: { id: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function renew() {
    setPending(true);
    setMessage("");
    const response = await fetch(`/api/applications/${id}/renew`, { method: "POST" });
    const body = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
    setPending(false);
    if (!response.ok || !body.id) {
      setMessage(body.error ?? "再申請できませんでした");
      return;
    }
    router.push(`/applications/${body.id}`);
  }

  return (
    <div className="stack" style={{ margin: "12px 0" }}>
      <button className="btn" type="button" onClick={renew} disabled={pending}>
        再申請する
      </button>
      {message ? <p className="error">{message}</p> : null}
    </div>
  );
}

"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useMessages } from "@/components/locale";
import { translateError } from "@/src/shared/messages";
import { requestMessages } from "@/src/shared/request-messages";

export function RenewButton({ id, action = "renew" }: { id: string; action?: "renew" | "copy" }) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const t = requestMessages(locale);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function renew() {
    setPending(true);
    setMessage("");
    const response = await fetch(`/api/applications/${id}/${action}`, { method: "POST" });
    const body = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
    setPending(false);
    if (!response.ok || !body.id) {
      setMessage(translateError(body.error ?? m.renewFailed, locale));
      return;
    }
    router.push(`/applications/${body.id}`);
  }

  return (
    <div className="stack" style={{ margin: "12px 0" }}>
      <button className="btn" type="button" onClick={renew} disabled={pending}>
        {action === "copy" ? t.copy : m.renew}
      </button>
      {action === "copy" ? <span className="muted">{t.copyNote}</span> : null}
      {message ? <p className="error">{message}</p> : null}
    </div>
  );
}

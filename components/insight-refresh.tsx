"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLocale, useMessages } from "@/components/locale";
import { translateError } from "@/src/shared/messages";

export function InsightRefresh({ projectId }: { projectId: string }) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(false);
  const [pending, setPending] = useState(false);

  async function refresh() {
    setPending(true);
    setMessage("");
    const response = await fetch(`/api/projects/${projectId}/insight`, { method: "POST" });
    const body = (await response.json().catch(() => ({}))) as { error?: string; failed?: boolean };
    setPending(false);
    if (!response.ok) {
      setOk(false);
      setMessage(translateError(body.error ?? m.insightRetry, locale));
      return;
    }
    setOk(!body.failed);
    setMessage(body.failed ? translateError(body.error || m.insightRetry, locale) : m.insightUpdated);
    router.refresh();
  }

  return (
    <div className="stack">
      {message ? <p className={ok ? "muted" : "error"}>{message}</p> : null}
      <button className="btn" type="button" disabled={pending} onClick={() => void refresh()}>
        {m.refreshInsight}
      </button>
    </div>
  );
}

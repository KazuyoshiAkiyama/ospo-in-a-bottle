"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useReducer, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useMessages } from "@/components/locale";
import { translateError } from "@/src/shared/messages";

type Result = { ok: boolean; text: string };

export function useSend() {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [result, setResult] = useState<Result | null>(null);
  const [pending, setPending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [, renderAgain] = useReducer((count: number) => count + 1, 0);

  // Next.js 15.5 sometimes shows a finished refresh only at the next render, which may never come.
  useEffect(() => {
    if (!refreshing) return;
    const timer = setInterval(renderAgain, 300);
    return () => clearInterval(timer);
  }, [refreshing]);

  /** Resolves with the answer of the server, or with null after an error. */
  async function send<T = unknown>(url: string, method: string, body: unknown, done: string): Promise<T | null> {
    setResult(null);
    setPending(true);
    try {
      const response = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as T & { error?: string };
      if (!response.ok) {
        setResult({ ok: false, text: translateError(payload.error ?? m.saveFailed, locale) });
        return null;
      }
      setResult({ ok: true, text: done });
      startRefresh(() => router.refresh());
      return payload;
    } catch {
      setResult({ ok: false, text: m.saveFailed });
      return null;
    } finally {
      setPending(false);
    }
  }

  return { send, result, pending, clear: () => setResult(null) };
}

export function SendResult({ result }: { result: Result | null }) {
  if (!result) return null;
  return (
    <p className={result.ok ? "muted" : "error"} role={result.ok ? "status" : "alert"}>
      {result.text}
    </p>
  );
}

"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useLocale, useMessages } from "@/components/locale";
import { translateError } from "@/src/shared/messages";

export type SmtpView = {
  notifier: string;
  host: string;
  port: string;
  secure: boolean;
  from: string;
  authConfigured: boolean;
  ready: boolean;
};

export function SmtpPanel({ status }: { status: SmtpView }) {
  const m = useMessages();
  const locale = useLocale();
  const [to, setTo] = useState("");
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(false);
  const [pending, setPending] = useState(false);

  return (
    <section className="card" style={{ marginTop: 16 }}>
      <h2>{m.smtpTitle}</h2>
      <dl className="facts">
        <dt>{m.smtpNotifier}</dt>
        <dd>{status.notifier}</dd>
        <dt>{m.smtpHost}</dt>
        <dd>{status.host || m.dash}</dd>
        <dt>{m.smtpPort}</dt>
        <dd>{status.port || m.dash}</dd>
        <dt>{m.smtpTls}</dt>
        <dd>{status.secure ? m.on : m.off}</dd>
        <dt>{m.smtpFrom}</dt>
        <dd>{status.from || m.dash}</dd>
        <dt>{m.smtpAuth}</dt>
        <dd>{status.authConfigured ? m.smtpAuthSet : m.smtpAuthUnset}</dd>
      </dl>
      <p className="muted">{status.ready ? m.smtpReady : m.smtpIncomplete}</p>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          setPending(true);
          setMessage("");
          setOk(false);
          void fetch("/api/settings/smtp-test", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ to }),
          })
            .then(async (response) => {
              const payload = (await response.json().catch(() => ({}))) as { error?: string };
              setPending(false);
              setOk(response.ok);
              setMessage(response.ok ? m.testSent : translateError(payload.error ?? m.testFailed, locale));
            })
            .catch(() => {
              setPending(false);
              setMessage(m.testFailed);
            });
        }}
      >
        <div className="field">
          <label htmlFor="smtpTo">{m.testRecipient}</label>
          <input id="smtpTo" type="email" value={to} onChange={(event) => setTo(event.target.value)} required />
        </div>
        {message ? <p className={ok ? "muted" : "error"}>{message}</p> : null}
        <button className="btn" type="submit" disabled={pending}>
          {m.testSend}
        </button>
      </form>
    </section>
  );
}

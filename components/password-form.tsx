"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useLocale, useMessages } from "@/components/locale";
import { translateError } from "@/src/shared/messages";

export function PasswordForm({ available }: { available: boolean }) {
  const m = useMessages();
  const locale = useLocale();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(false);
  const [pending, setPending] = useState(false);

  if (!available) return <p>{m.passwordSsoNotice}</p>;

  return (
    <form
      className="card stack"
      onSubmit={(event) => {
        event.preventDefault();
        setPending(true);
        setMessage("");
        setOk(false);
        void fetch("/api/account/password", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
        })
          .then(async (response) => {
            const payload = (await response.json().catch(() => ({}))) as { error?: string };
            setPending(false);
            if (!response.ok) {
              setMessage(translateError(payload.error ?? m.saveFailed, locale));
              return;
            }
            setOk(true);
            setMessage(m.passwordChanged);
            setCurrentPassword("");
            setNewPassword("");
            setConfirmPassword("");
          })
          .catch(() => {
            setPending(false);
            setMessage(m.saveFailed);
          });
      }}
    >
      <div className="field">
        <label htmlFor="currentPassword">{m.currentPassword}</label>
        <input id="currentPassword" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="newPassword">{m.newPassword}</label>
        <input id="newPassword" type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required minLength={8} />
      </div>
      <div className="field">
        <label htmlFor="confirmPassword">{m.confirmPassword}</label>
        <input id="confirmPassword" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required minLength={8} />
      </div>
      {message ? <p className={ok ? "muted" : "error"}>{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        {m.changePassword}
      </button>
    </form>
  );
}

"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useLocale, useMessages } from "@/components/locale";
import { translateError } from "@/src/shared/messages";

export function LoginPanel({
  people,
  failed,
}: {
  people: { id: string; name: string; role: string; roleLabel: string; department: string }[];
  failed: boolean;
}) {
  const m = useMessages();
  const locale = useLocale();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState(failed ? m.loginFailed : "");
  const [pending, setPending] = useState(false);

  async function enter(body: Record<string, string>) {
    setPending(true);
    setMessage("");
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      setPending(false);
      setMessage(translateError(payload.error ?? m.loginFailed, locale));
      return;
    }
    window.location.href = "/";
  }

  return (
    <div className="stack">
      {people.map((person) => (
        <button key={person.id} className="person" type="button" disabled={pending} onClick={() => void enter({ userId: person.id })}>
          <span>
            <strong>{person.name}</strong>
            <br />
            <small>{person.department}</small>
          </span>
          <span>{person.roleLabel}</span>
        </button>
      ))}
      <form
        className="password stack"
        onSubmit={(event) => {
          event.preventDefault();
          void enter({ email, password });
        }}
      >
        <div className="field">
          <label htmlFor="email">{m.email}</label>
          <input id="email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="password">{m.password}</label>
          <input id="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
        </div>
        <button className="btn" type="submit" disabled={pending}>
          {m.passwordLogin}
        </button>
      </form>
      {message ? <p className="error">{message}</p> : null}
    </div>
  );
}

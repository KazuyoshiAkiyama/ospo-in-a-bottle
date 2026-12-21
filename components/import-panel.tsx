"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useMessages } from "@/components/locale";
import { formatDateTime } from "@/src/shared/format";
import { translateError } from "@/src/shared/messages";

type Duplicate = { filename: string; importedAt: string; rowCount: number };
type CsvError = { row: number | null; message: string };

export function ImportPanel() {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<CsvError[]>([]);
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(false);
  const [pending, setPending] = useState(false);

  async function send(confirm: boolean, mode: "add" | "replace") {
    if (!file) {
      setOk(false);
      setMessage(m.chooseFile);
      return;
    }
    if (confirm && reason.trim().length === 0) {
      setOk(false);
      setMessage(m.reasonNeeded);
      return;
    }
    setPending(true);
    setMessage("");
    setOk(false);
    setErrors([]);
    const body = new FormData();
    body.set("file", file);
    if (confirm) {
      body.set("confirm", "yes");
      body.set("mode", mode);
      body.set("reason", reason.trim());
    }
    const response = await fetch("/api/amounts/import", { method: "POST", body });
    const payload = (await response.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      duplicate?: Duplicate;
      errors?: CsvError[];
      rowCount?: number;
    };
    setPending(false);
    if (response.status === 409 && payload.duplicate) {
      setDuplicate(payload.duplicate);
      return;
    }
    if (!response.ok) {
      setDuplicate(null);
      setErrors(payload.errors ?? []);
      setMessage(translateError(payload.error ?? m.errorTitle, locale));
      return;
    }
    setDuplicate(null);
    setReason("");
    setOk(true);
    setMessage(m.importedRows(payload.rowCount ?? 0));
    router.refresh();
  }

  return (
    <section className="card stack">
      <h2>{m.importCsv}</h2>
      <p className="muted">{m.importHelp}</p>
      <div className="field">
        <span id="file-label">{m.file}</span>
        <label className="btn file-btn">
          {file ? file.name : m.chooseCsv}
          <input
            id="file"
            type="file"
            accept=".csv,text/csv"
            aria-labelledby="file-label"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setDuplicate(null);
              setErrors([]);
              setMessage("");
            }}
          />
        </label>
      </div>
      <div className="form-actions">
        <button className="btn primary" type="button" disabled={pending} onClick={() => void send(false, "add")}>
          {m.importAction}
        </button>
        <a className="btn" href="/api/amounts/sample">
          {m.sample}
        </a>
        <a className="btn" href="/api/amounts/sample?kind=errors">
          {m.errorSample}
        </a>
      </div>
      {duplicate ? (
        <div className="banner">
          <p>{m.duplicateImport(formatDateTime(duplicate.importedAt), duplicate.filename, duplicate.rowCount)}</p>
          <div className="field">
            <label htmlFor="reason">{m.reimportReason}</label>
            <textarea id="reason" value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} />
          </div>
          <div className="form-actions">
            <button className="btn" type="button" disabled={pending} onClick={() => void send(true, "replace")}>
              {m.replacePrevious}
            </button>
            <button className="btn" type="button" disabled={pending} onClick={() => void send(true, "add")}>
              {m.addRows}
            </button>
          </div>
        </div>
      ) : null}
      {message ? <p className={ok ? "muted" : "error"}>{message}</p> : null}
      {errors.length > 0 ? (
        <ul>
          {errors.map((error, index) => (
            <li key={`${error.row}-${index}`}>
              {error.row ? m.rowError(error.row, locale === "en" ? translateError(error.message, locale) : error.message) : locale === "en" ? translateError(error.message, locale) : error.message}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

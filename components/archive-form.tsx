"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLocale, useMessages } from "@/components/locale";
import { translateError } from "@/src/shared/messages";

type ArchiveItem = {
  id: string;
  purposeLabel: string;
  fiscalYear: number | null;
  sha256: string;
  target: string;
  key: string;
};

export function ArchiveForm({
  years,
  current,
  archives,
  localArchive,
}: {
  years: number[];
  current: number;
  archives: ArchiveItem[];
  localArchive: boolean;
}) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [year, setYear] = useState(years.includes(current) ? current : years[0]);
  const [items, setItems] = useState(archives);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    setSaved(false);
    const response = await fetch("/api/archives", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fiscalYear: year }),
    });
    const body = (await response.json().catch(() => ({}))) as ArchiveItem & { error?: string };
    setPending(false);
    if (!response.ok || !body.id) {
      setMessage(translateError(body.error ?? m.saveFailed, locale));
      return;
    }
    setItems((currentItems) => [body, ...currentItems.filter((item) => item.id !== body.id)]);
    setSaved(true);
    setMessage(m.archiveSaved(m.fiscalYear(year), body.sha256.slice(0, 12)));
    router.refresh();
  }

  return (
    <>
      <form className="stack" onSubmit={save}>
        <div className="field">
          <label htmlFor="archiveYear">{m.year}</label>
          <select id="archiveYear" value={year} onChange={(event) => setYear(Number(event.target.value))}>
            {years.map((item) => (
              <option key={item} value={item}>
                {m.fiscalYear(item)}
              </option>
            ))}
          </select>
        </div>
        {message ? <p className={saved ? "muted" : "error"}>{message}</p> : null}
        <button className="btn primary" type="submit" disabled={pending}>
          {m.createArchive}
        </button>
      </form>
      {items.length === 0 ? <p className="muted">{m.archiveEmpty}</p> : null}
      {items.length > 0 ? (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              {locale === "en" ? (item.purposeLabel === "監査ダイジェスト" ? "Audit digest" : m.archive) : item.purposeLabel}
              {item.fiscalYear ? ` ${m.fiscalYear(item.fiscalYear)}` : ""} {item.sha256.slice(0, 12)}
              {localArchive && item.target === "local-dir" ? (
                <>
                  {" "}
                  <a href={`/api/archives/${item.id}`}>{m.download}</a>
                </>
              ) : (
                <span className="muted"> {item.key}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

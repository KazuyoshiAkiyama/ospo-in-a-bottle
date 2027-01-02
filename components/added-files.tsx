"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FilePicker } from "@/components/dynamic-form";
import { useLocale } from "@/components/locale";
import type { Upload } from "@/components/upload-file";
import { formatDateTime } from "@/src/shared/format";
import type { FileRef } from "@/src/shared/form-values";
import { translateError } from "@/src/shared/messages";
import { requestMessages } from "@/src/shared/request-messages";

export type LaterField = { key: string; label: string; help?: string; template?: string; files: (FileRef & { addedAt: string; addedBy: string })[] };
type Change = (input: { field: string; file: FileRef; remove: boolean }) => Promise<string | null>;

export function AddedFilesCard({ id, fields, canAdd, change, upload, fileHref = (file) => `/api/applications/${id}/files/${file}` }: { id: string; fields: LaterField[]; canAdd: boolean; change?: Change; upload?: Upload; fileHref?: ((file: string) => string) | null }) {
  const locale = useLocale();
  const t = requestMessages(locale);
  const router = useRouter();
  const [error, setError] = useState("");
  const send: Change = change ?? (async ({ field, file, remove }) => {
    const response = await fetch(`/api/applications/${id}/files/${file.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ field, remove }) }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { error?: string } | null;
    if (response?.ok) router.refresh();
    return response?.ok ? null : (body?.error ?? t.uploadFailed);
  });
  async function run(input: Parameters<Change>[0]) {
    const problem = await send(input);
    setError(problem ? translateError(problem, locale) : "");
  }
  return (
    <section className="card stack" style={{ marginTop: 16 }}>
      <h2>{t.addedFiles}</h2>
      {fields.map((field) => (
        <div className="field" key={field.key}>
          <h3>{field.label}</h3>
          {field.files.length === 0 ? <p className="muted">{t.noFiles}</p> : null}
          {field.files.map((file) => (
            <div className="input-row" key={file.id}>
              <span className="wrap-anywhere">
                {fileHref ? <a href={fileHref(file.id)}>{file.name}</a> : file.name} <span className="muted">{t.addedBy(file.addedBy, formatDateTime(file.addedAt))}</span>
              </span>
              {canAdd ? (
                <button type="button" className="btn" aria-label={`${t.remove}: ${file.name}`} onClick={() => void run({ field: field.key, file, remove: true })}>
                  {t.remove}
                </button>
              ) : null}
            </div>
          ))}
          {canAdd ? (
            <>
              {field.help ? <span className="help">{field.help}</span> : null}
              {field.template ? <a href={field.template} download>{t.template}</a> : null}
              <label htmlFor={`add-${field.key}`}>{t.addFile}: {field.label}</label>
              <FilePicker id={`add-${field.key}`} upload={upload} onAdded={(file) => run({ field: field.key, file, remove: false })} />
            </>
          ) : null}
        </div>
      ))}
      {error ? <p className="error" role="alert">{error}</p> : null}
    </section>
  );
}

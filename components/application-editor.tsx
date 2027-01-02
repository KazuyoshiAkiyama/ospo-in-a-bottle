"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DynamicForm, savedValues, toPayload, type FormTools, type FormView } from "@/components/dynamic-form";
import { useLocale, useMessages } from "@/components/locale";
import { ManagerField, initialManager, type ManagerChoice } from "@/components/manager-field";
import { RouteCheck, RouteLine, useRoutePreview } from "@/components/route-check";
import { translateError, translateFieldErrors } from "@/src/shared/messages";

export function ApplicationEditor({
  id,
  ui,
  saved: savedData,
  tools,
  fiscalYear,
  years,
  lockVersion,
  canSubmit,
  managers,
  managerId = null,
}: {
  id: string;
  ui: FormView;
  /** The data of the saved version. */
  saved: Record<string, unknown>;
  tools: FormTools;
  fiscalYear: number;
  years: number[];
  lockVersion: number;
  canSubmit: boolean;
  managers?: ManagerChoice[];
  managerId?: string | null;
}) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [values, setValues] = useState(() => savedValues(ui, savedData));
  const [year, setYear] = useState(fiscalYear);
  const [manager, setManager] = useState(() => initialManager(managers ?? [], managerId));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  const data = toPayload(ui, values);
  const check = useRoutePreview(JSON.stringify({ applicationId: id, data }));
  const asksManager = managers && !check.preview?.judgment.allowed;

  async function save(submit: boolean) {
    setPending(true);
    setMessage("");
    setErrors({});
    const saved = await fetch(`/api/applications/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fiscalYear: year, data, lockVersion, managerId: managers ? manager : undefined }),
    });
    const body = (await saved.json().catch(() => ({}))) as { lockVersion?: number; error?: string; fields?: Record<string, string> };
    if (!saved.ok || !body.lockVersion) {
      setPending(false);
      setErrors(translateFieldErrors(body.fields ?? {}, Object.fromEntries(ui.order.map((key) => [key, ui.fields[key]?.label ?? key])), locale));
      setMessage(translateError(body.error ?? m.errorTitle, locale));
      return;
    }
    if (!submit) {
      setPending(false);
      router.refresh();
      return;
    }
    const submitted = await fetch(`/api/applications/${id}/transition`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "submit", comment: "", lockVersion: body.lockVersion }),
    });
    const submittedBody = (await submitted.json().catch(() => ({}))) as { error?: string; fields?: Record<string, string> };
    setPending(false);
    if (!submitted.ok) {
      setErrors(translateFieldErrors(submittedBody.fields ?? {}, Object.fromEntries(ui.order.map((key) => [key, ui.fields[key]?.label ?? key])), locale));
      setMessage(translateError(submittedBody.error ?? m.errorTitle, locale));
      router.refresh();
      return;
    }
    // Next.js 15.5 sometimes fetches a refresh and does not show it.
    window.location.reload();
  }

  return (
    <form
      className="card request-form editor"
      onSubmit={(event) => {
        event.preventDefault();
        void save(true);
      }}
    >
      <div className="stack">
      <h2>{m.contents}</h2>
      <div className="field">
        <label htmlFor="fiscalYear">{m.year}</label>
        <select id="fiscalYear" value={year} onChange={(event) => setYear(Number(event.target.value))}>
          {years.includes(year) ? null : <option value={year}>{m.fiscalYear(year)}</option>}
          {years.map((item) => (
            <option key={item} value={item}>
              {m.fiscalYear(item)}
            </option>
          ))}
        </select>
      </div>
      {asksManager ? <ManagerField managers={managers} value={manager} disabled={pending} onChange={setManager} /> : null}
      <DynamicForm ui={ui} values={values} errors={errors} disabled={pending} tools={tools} onChange={(key, value) => setValues((current) => ({ ...current, [key]: typeof value === "function" ? value(current[key]) : value }))} />
        <RouteLine {...check} locale={locale} />
      </div>
      <RouteCheck {...check} locale={locale} />
      <div className="stack">
      {message ? <p className="error" role="alert">{message}</p> : null}
      <div className="form-actions">
        <button className="btn" type="button" disabled={pending} onClick={() => void save(false)}>
          {m.saveDraft}
        </button>
        {canSubmit ? (
          <button className="btn primary" type="submit" disabled={pending}>
            {m.submit}
          </button>
        ) : null}
      </div>
      </div>
    </form>
  );
}

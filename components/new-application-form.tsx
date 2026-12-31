"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DynamicForm, defaultValues, toPayload, type FormView } from "@/components/dynamic-form";
import { useLocale, useMessages } from "@/components/locale";
import { ManagerField, initialManager, type ManagerChoice } from "@/components/manager-field";
import { translateError, translateFieldErrors } from "@/src/shared/messages";

export function NewApplicationForm({
  type,
  ui,
  years,
  defaultYear,
  route,
  eventId,
  initial,
  managers,
  managerId = null,
}: {
  type: "contribution" | "publication" | "event_attendance" | "event_talk" | "sponsorship";
  ui: FormView;
  years: number[];
  defaultYear: number;
  route: string;
  eventId?: string;
  initial?: Record<string, string>;
  managers?: ManagerChoice[];
  managerId?: string | null;
}) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [values, setValues] = useState(() => ({ ...defaultValues(ui), ...initial }));
  const [fiscalYear, setFiscalYear] = useState(defaultYear);
  const [manager, setManager] = useState(() => initialManager(managers ?? [], managerId));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function send(submit: boolean) {
    setPending(true);
    setMessage("");
    setErrors({});
    const response = await fetch("/api/applications", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type, fiscalYear, data: toPayload(ui, values), submit, eventId, managerId: managers ? manager : undefined }),
    });
    const body = (await response.json().catch(() => ({}))) as { id?: string; error?: string; fields?: Record<string, string> };
    setPending(false);
    if (!response.ok || !body.id) {
      setErrors(translateFieldErrors(body.fields ?? {}, Object.fromEntries(ui.order.map((key) => [key, ui.fields[key]?.label ?? key])), locale));
      setMessage(translateError(body.error ?? m.errorTitle, locale));
      return;
    }
    router.push(`/applications/${body.id}`);
    router.refresh();
  }

  return (
    <form
      className="card stack"
      onSubmit={(event) => {
        event.preventDefault();
        void send(true);
      }}
    >
      <p className="muted">{route}</p>
      <div className="field">
        <label htmlFor="fiscalYear">{m.year}</label>
        <select id="fiscalYear" value={fiscalYear} onChange={(event) => setFiscalYear(Number(event.target.value))}>
          {years.map((year) => (
            <option key={year} value={year}>
              {m.fiscalYear(year)}
            </option>
          ))}
        </select>
      </div>
      {managers ? <ManagerField managers={managers} value={manager} disabled={pending} onChange={setManager} /> : null}
      <DynamicForm ui={ui} values={values} errors={errors} disabled={pending} onChange={(key, value) => setValues((current) => ({ ...current, [key]: value }))} />
      {message ? <p className="error">{message}</p> : null}
      <div className="form-actions">
        <button className="btn" type="button" disabled={pending} onClick={() => void send(false)}>
          {m.saveDraft}
        </button>
        <button className="btn primary" type="submit" disabled={pending}>
          {m.submit}
        </button>
      </div>
    </form>
  );
}

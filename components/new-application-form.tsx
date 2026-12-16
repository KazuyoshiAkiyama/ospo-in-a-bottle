"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DynamicForm, defaultValues, toPayload, type FormView } from "@/components/dynamic-form";
import { fiscalYearLabel } from "@/src/shared/format";

export function NewApplicationForm({
  type,
  ui,
  years,
  defaultYear,
  route,
  eventId,
  initial,
}: {
  type: "contribution" | "publication" | "event_attendance" | "event_talk" | "sponsorship";
  ui: FormView;
  years: number[];
  defaultYear: number;
  route: string;
  eventId?: string;
  initial?: Record<string, string>;
}) {
  const router = useRouter();
  const [values, setValues] = useState(() => ({ ...defaultValues(ui), ...initial }));
  const [fiscalYear, setFiscalYear] = useState(defaultYear);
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
      body: JSON.stringify({ type, fiscalYear, data: toPayload(ui, values), submit, eventId }),
    });
    const body = (await response.json().catch(() => ({}))) as { id?: string; error?: string; fields?: Record<string, string> };
    setPending(false);
    if (!response.ok || !body.id) {
      setErrors(body.fields ?? {});
      setMessage(body.error ?? "保存できませんでした");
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
      <p className="muted">経路: {route}</p>
      <div className="field">
        <label htmlFor="fiscalYear">年度</label>
        <select id="fiscalYear" value={fiscalYear} onChange={(event) => setFiscalYear(Number(event.target.value))}>
          {years.map((year) => (
            <option key={year} value={year}>
              {fiscalYearLabel(year)}
            </option>
          ))}
        </select>
      </div>
      <DynamicForm ui={ui} values={values} errors={errors} disabled={pending} onChange={(key, value) => setValues((current) => ({ ...current, [key]: value }))} />
      {message ? <p className="error">{message}</p> : null}
      <div className="form-actions">
        <button className="btn" type="button" disabled={pending} onClick={() => void send(false)}>
          下書き保存
        </button>
        <button className="btn primary" type="submit" disabled={pending}>
          申請する
        </button>
      </div>
    </form>
  );
}

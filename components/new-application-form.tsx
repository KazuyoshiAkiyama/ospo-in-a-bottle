"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Callout } from "@/components/callout";
import { DynamicForm, defaultValues, toPayload, type FormView } from "@/components/dynamic-form";
import { useLocale, useMessages } from "@/components/locale";
import { ManagerField, initialManager, type ManagerChoice } from "@/components/manager-field";
import { RouteCheck, RouteLine, useRoutePreview, type LoadPreview } from "@/components/route-check";
import type { AppType } from "@/src/server/types";
import { translateError, translateFieldErrors } from "@/src/shared/messages";
import { noticeText } from "@/src/shared/notice";

export type RequestKind = { type: AppType; label: string; ui: FormView; managerRequired: boolean };
export type EventChoice = { id: string; title: string; url: string; startsOn: string; fiscalYear: number };
type Values = Record<string, string | boolean>;

export type RequestBody = { type: AppType; fiscalYear: number; data: Record<string, unknown>; submit: boolean; eventId?: string; managerId?: string };
export type SendResult = { id?: string; error?: string; fields?: Record<string, string> };

async function postRequest(body: RequestBody): Promise<SendResult> {
  const response = await fetch("/api/applications", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  return ((await response?.json().catch(() => null)) ?? {}) as SendResult;
}

function isEventType(type: AppType): boolean {
  return type !== "contribution" && type !== "publication";
}

function keepMatchingValues(ui: FormView, values: Values): Values {
  const fitted = defaultValues(ui);
  for (const key of ui.order) {
    const options = ui.fields[key]?.options;
    if (key in values && (!options || options.some((option) => option.value === values[key]))) fitted[key] = values[key];
  }
  return fitted;
}

function eventValues(event: EventChoice | undefined): Values {
  return event ? { title: event.title, eventName: event.title, eventUrl: event.url, startsOn: event.startsOn, talkTitle: event.title } : {};
}

export function NewApplicationForm({
  kinds,
  initialType,
  events,
  initialEventId,
  years,
  defaultYear,
  managers,
  managerId = null,
  sendRequest = postRequest,
  loadPreview,
  hrefFor = (id) => `/applications/${id}`,
}: {
  kinds: RequestKind[];
  initialType: AppType;
  events: EventChoice[];
  initialEventId: string;
  years: number[];
  defaultYear: number;
  managers: ManagerChoice[];
  managerId?: string | null;
  sendRequest?: (body: RequestBody) => Promise<SendResult>;
  loadPreview?: LoadPreview;
  hrefFor?: (id: string) => string;
}) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const t = noticeText(locale);
  const [type, setType] = useState(initialType);
  const [eventId, setEventId] = useState(initialEventId);
  const [typed, setTyped] = useState<Values>(() => eventValues(events.find((item) => item.id === initialEventId)));
  const [fiscalYear, setFiscalYear] = useState(defaultYear);
  const [manager, setManager] = useState(() => initialManager(managers, managerId));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  const { ui, managerRequired } = kinds.find((kind) => kind.type === type) ?? kinds[0];
  const forEvent = isEventType(type);
  const event = forEvent ? events.find((item) => item.id === eventId) : undefined;
  const values = keepMatchingValues(ui, typed);
  const data = toPayload(ui, values);
  const check = useRoutePreview(JSON.stringify({ type, data }), loadPreview);
  const asksManager = managerRequired && !check.preview?.judgment.allowed;

  async function send(submit: boolean) {
    setPending(true);
    setMessage("");
    setErrors({});
    const body = await sendRequest({ type, fiscalYear: event?.fiscalYear ?? fiscalYear, data, submit, eventId: event?.id, managerId: managerRequired ? manager : undefined });
    setPending(false);
    if (!body.id) {
      setErrors(translateFieldErrors(body.fields ?? {}, Object.fromEntries(ui.order.map((key) => [key, ui.fields[key]?.label ?? key])), locale));
      setMessage(translateError(body.error ?? m.errorTitle, locale));
      return;
    }
    router.push(hrefFor(body.id));
    router.refresh();
  }

  return (
    <form
      className="card request-form"
      onSubmit={(submitted) => {
        submitted.preventDefault();
        void send(true);
      }}
    >
      <div className="stack">
        <div className="field">
          <label htmlFor="requestType">{m.type}</label>
          <select id="requestType" value={type} disabled={pending} onChange={(change) => { setType(change.target.value as AppType); setErrors({}); setMessage(""); }}>
            {kinds.map((kind) => (
              <option key={kind.type} value={kind.type}>
                {kind.label}
              </option>
            ))}
          </select>
        </div>
        {forEvent ? (
          <div className="field">
            <label htmlFor="requestEvent">{t.event}</label>
            <select
              id="requestEvent"
              value={eventId}
              required
              disabled={pending}
              onChange={(change) => {
                setEventId(change.target.value);
                const filled = eventValues(events.find((item) => item.id === eventId));
                const next = eventValues(events.find((item) => item.id === change.target.value));
                setTyped((current) => ({ ...current, ...Object.fromEntries(Object.keys({ ...filled, ...next }).filter((key) => !current[key] || current[key] === filled[key]).map((key) => [key, next[key] ?? ""])) }));
              }}
            >
              <option value="">{t.chooseEvent}</option>
              {events.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
            {events.length === 0 ? <p className="muted">{t.noEvents}</p> : null}
          </div>
        ) : (
          <>
            <Callout icon="shield" title={m.criticalChecks}>
              {type === "publication" ? `${m.confidentialCheck} · ${m.copyrightCheck} · ${m.patentCheck}` : `${m.confidentialCheck} · ${m.claDco}`}
            </Callout>
            <div className="field">
              <label htmlFor="fiscalYear">{m.year}</label>
              <select id="fiscalYear" value={fiscalYear} onChange={(change) => setFiscalYear(Number(change.target.value))}>
                {years.map((year) => (
                  <option key={year} value={year}>
                    {m.fiscalYear(year)}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
        {asksManager ? <ManagerField managers={managers} value={manager} disabled={pending} onChange={setManager} /> : null}
        <DynamicForm ui={ui} values={values} errors={errors} disabled={pending} onChange={(key, value) => setTyped((current) => ({ ...current, [key]: value }))} />
        <RouteLine {...check} locale={locale} />
      </div>
      <RouteCheck {...check} locale={locale} />
      <div className="stack">
        {message ? <p className="error" role="alert">{message}</p> : null}
        <div className="form-actions">
          <button className="btn" type="button" disabled={pending || (forEvent && !event)} onClick={() => void send(false)}>
            {m.saveDraft}
          </button>
          <button className="btn primary" type="submit" disabled={pending}>
            {m.submit}
          </button>
        </div>
      </div>
    </form>
  );
}

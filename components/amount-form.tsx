"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useMessages } from "@/components/locale";
import { translateError } from "@/src/shared/messages";

type Membership = { applicationId: string; title: string; counterparty: string; amount: string };

/** With a membership, the form records the payment for that completed request. */
export function AmountForm({ years, defaultYear, membership }: { years: number[]; defaultYear: number; membership?: Membership }) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [fiscalYear, setFiscalYear] = useState(defaultYear);
  const [category, setCategory] = useState(membership ? "membership" : "sponsor");
  const [title, setTitle] = useState(membership?.title ?? "");
  const [counterparty, setCounterparty] = useState(membership?.counterparty ?? "");
  const [amount, setAmount] = useState(membership?.amount ?? "");
  const [occurredOn, setOccurredOn] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const response = await fetch("/api/amounts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fiscalYear,
        category,
        title,
        counterparty,
        amountJpy: Number(amount),
        occurredOn,
        referenceNo,
        note,
        applicationId: membership?.applicationId,
      }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    setPending(false);
    if (!response.ok) {
      setMessage(translateError(body.error ?? m.registerFailed, locale));
      return;
    }
    router.push(membership ? `/applications/${membership.applicationId}` : "/amounts");
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={submit}>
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
      <div className="field">
        <label htmlFor="category">{m.category}</label>
        <select id="category" value={category} disabled={Boolean(membership)} onChange={(event) => setCategory(event.target.value)}>
          {membership ? <option value="membership">{m.membership}</option> : null}
          <option value="sponsor">{m.sponsor}</option>
          <option value="exhibit">{m.exhibit}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="title">{m.title}</label>
        <input id="title" value={title} required maxLength={200} onChange={(event) => setTitle(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="counterparty">{m.counterparty}</label>
        <input id="counterparty" value={counterparty} maxLength={200} onChange={(event) => setCounterparty(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="amount">{m.amountYen}</label>
        <input id="amount" type="number" min={0} required value={amount} onChange={(event) => setAmount(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="occurredOn">{m.occurredOn}</label>
        <input id="occurredOn" type="date" required value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="referenceNo">{m.referenceNo}</label>
        <input id="referenceNo" value={referenceNo} required={Boolean(membership)} maxLength={80} onChange={(event) => setReferenceNo(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="note">{m.remarks}</label>
        <textarea id="note" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
      </div>
      {message ? <p className="error">{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        {m.recordAction}
      </button>
    </form>
  );
}

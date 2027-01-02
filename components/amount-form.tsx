"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useMessages } from "@/components/locale";
import { currencyOptions, formatMoney, roundMoney } from "@/src/shared/currencies";
import { translateError } from "@/src/shared/messages";
import { requestMessages } from "@/src/shared/request-messages";

type Membership = { applicationId: string; title: string; counterparty: string; amount: string; currency: string };
type Rate = { rate: number; date: string; source: string };
type RateReply = Partial<Rate> & { error?: string };

export function AmountForm({ years, defaultYear, membership, homeCurrency }: { years: number[]; defaultYear: number; membership?: Membership; homeCurrency: string }) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [fiscalYear, setFiscalYear] = useState(defaultYear);
  const [category, setCategory] = useState(membership ? "membership" : "sponsor");
  const [title, setTitle] = useState(membership?.title ?? "");
  const [counterparty, setCounterparty] = useState(membership?.counterparty ?? "");
  const [amount, setAmount] = useState(membership?.amount ?? "");
  const t = requestMessages(locale);
  const [currency, setCurrency] = useState(membership?.currency ?? homeCurrency);
  const [quote, setQuote] = useState<Rate | null>(null);
  const [manual, setManual] = useState(false);
  const [rate, setRate] = useState("");
  const [basis, setBasis] = useState("");
  const [occurredOn, setOccurredOn] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  const foreign = currency !== homeCurrency;
  const used = manual ? Number(rate) : quote?.rate;

  async function loadRate() {
    setPending(true);
    setMessage("");
    const response = await fetch("/api/amounts/rate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ currency, date: occurredOn }) }).catch(() => null);
    const body = ((await response?.json().catch(() => null)) ?? {}) as RateReply;
    setPending(false);
    if (body.rate && body.date && body.source) return setQuote({ rate: body.rate, date: body.date, source: body.source });
    setMessage(translateError(body.error ?? m.registerFailed, locale));
    setManual(true);
  }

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
        amount: Number(amount),
        currency,
        manualRate: foreign && manual ? { rate: Number(rate), basis } : undefined,
        occurredOn,
        referenceNo,
        note,
        applicationId: membership?.applicationId,
      }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
    setPending(false);
    if (!response.ok) {
      setMessage(translateError(body.error ?? m.registerFailed, locale));
      if (body.code === "rate_unavailable") setManual(true);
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
        <label htmlFor="amount">{m.amount}</label>
        <input id="amount" type="number" min={0} step="any" required value={amount} onChange={(event) => setAmount(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="currency">{t.currency}</label>
        <select id="currency" value={currency} onChange={(event) => { setCurrency(event.target.value); setQuote(null); }}>
          {currencyOptions(locale).map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="occurredOn">{m.occurredOn}</label>
        <input id="occurredOn" type="date" required value={occurredOn} onChange={(event) => { setOccurredOn(event.target.value); setQuote(null); }} />
      </div>
      {foreign ? (
        <div className="stack">
          <label className="check">
            <input type="checkbox" checked={manual} onChange={(event) => setManual(event.target.checked)} />
            {t.manualRate}
          </label>
          {manual ? (
            <>
              <div className="field">
                <label htmlFor="rate">{t.rate(homeCurrency, currency)}</label>
                <input id="rate" type="number" min={0} step="any" required value={rate} onChange={(event) => setRate(event.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="basis">{t.rateBasis}</label>
                <input id="basis" required maxLength={200} value={basis} onChange={(event) => setBasis(event.target.value)} />
              </div>
            </>
          ) : (
            <>
              <button className="btn" type="button" disabled={pending || !occurredOn} onClick={() => void loadRate()}>{t.loadRate}</button>
              {quote ? <p role="status">{t.rateIs(currency, quote.rate, homeCurrency, quote.date, quote.source)}</p> : null}
            </>
          )}
          {used && Number(amount) > 0 ? <p>{t.converted(formatMoney(roundMoney(Number(amount) * used, homeCurrency), homeCurrency))}</p> : null}
        </div>
      ) : null}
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

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { fiscalYearLabel } from "@/src/shared/format";

export function AmountForm({ years, defaultYear }: { years: number[]; defaultYear: number }) {
  const router = useRouter();
  const [fiscalYear, setFiscalYear] = useState(defaultYear);
  const [category, setCategory] = useState("sponsor");
  const [title, setTitle] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [amount, setAmount] = useState("");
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
      }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    setPending(false);
    if (!response.ok) {
      setMessage(body.error ?? "登録できませんでした");
      return;
    }
    router.push("/amounts");
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={submit}>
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
      <div className="field">
        <label htmlFor="category">区分</label>
        <select id="category" value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="sponsor">協賛</option>
          <option value="exhibit">展示</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="title">件名</label>
        <input id="title" value={title} required maxLength={200} onChange={(event) => setTitle(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="counterparty">相手先</label>
        <input id="counterparty" value={counterparty} maxLength={200} onChange={(event) => setCounterparty(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="amount">金額（円）</label>
        <input id="amount" type="number" min={0} required value={amount} onChange={(event) => setAmount(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="occurredOn">発生日</label>
        <input id="occurredOn" type="date" required value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="referenceNo">伝票番号</label>
        <input id="referenceNo" value={referenceNo} maxLength={80} onChange={(event) => setReferenceNo(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="note">備考</label>
        <textarea id="note" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
      </div>
      {message ? <p className="error">{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        登録する
      </button>
    </form>
  );
}

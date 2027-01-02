// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { canViewAmounts, canWriteAmounts, listAmounts } from "@/src/server/amounts";
import { yearChoices } from "@/src/server/fiscal";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { getSettings } from "@/src/server/settings";
import { formatDate, formatDateTime } from "@/src/shared/format";
import { formatMoney } from "@/src/shared/currencies";
import { categoryLabel, messages } from "@/src/shared/messages";
import { requestMessages } from "@/src/shared/request-messages";

type Search = { fiscalYear?: string; category?: string; q?: string };

export default async function AmountsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const m = messages(locale);
  const t = requestMessages(locale);
  if (!canViewAmounts(actor)) {
    return (
      <>
        <h1>{m.pageAmounts}</h1>
        <p>{m.amountsDenied}</p>
      </>
    );
  }
  const query = await searchParams;
  const settings = await getSettings();
  const years = yearChoices(settings, "search");
  const fiscalYear = query.fiscalYear ? Number(query.fiscalYear) : undefined;
  const { items, total, homeCurrency, otherCurrencies } = await listAmounts(actor, {
    fiscalYear: Number.isInteger(fiscalYear) ? fiscalYear : undefined,
    category: query.category,
    q: query.q,
  });
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{m.pageAmounts}</h1>
          <p className="muted">{m.fiscalYearLabel} · {homeCurrency}</p>
        </div>
        {canWriteAmounts(actor) ? (
          <div className="form-actions">
            <Link className="btn" href="/amounts/new">
              {m.manualEntry}
            </Link>
            <Link className="btn primary" href="/amounts/import">
              {m.csvImport}
            </Link>
          </div>
        ) : null}
      </div>
      <form className="filters card" style={{ margin: "16px 0" }} method="get">
        <div className="field">
          <label htmlFor="fiscalYear">{m.year}</label>
          <select id="fiscalYear" name="fiscalYear" defaultValue={query.fiscalYear ?? ""}>
            <option value="">{m.all}</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {m.fiscalYear(year)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="category">{m.category}</label>
          <select id="category" name="category" defaultValue={query.category ?? ""}>
            <option value="">{m.all}</option>
            <option value="sponsor">{m.sponsor}</option>
            <option value="exhibit">{m.exhibit}</option>
            <option value="membership">{m.membership}</option>
          </select>
        </div>
        <div className="field grow">
          <label htmlFor="q">{m.keyword}</label>
          <input id="q" name="q" defaultValue={query.q ?? ""} placeholder={m.amountKeyword} />
        </div>
        <button className="btn primary" type="submit">
          {m.search}
        </button>
      </form>
      {items.length === 0 ? <p className="muted">{m.emptyAmounts}</p> : null}
      {items.length > 0 ? (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th className="nowrap">{m.year}</th>
                  <th className="nowrap">{m.category}</th>
                  <th>{m.title}</th>
                  <th>{m.counterparty}</th>
                  <th className="num nowrap">{m.amount}</th>
                  <th className="nowrap">{m.occurredOn}</th>
                  <th className="nowrap">{m.source}</th>
                  <th className="nowrap">{m.imported}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="nowrap" data-label={m.year}>
                      {m.fiscalYear(item.fiscalYear)}
                    </td>
                    <td className="nowrap" data-label={m.category}>
                      {categoryLabel(item.category, locale)}
                    </td>
                    <td data-label={m.title}>{item.applicationId ? <Link href={`/applications/${item.applicationId}`}>{item.title}</Link> : item.title}</td>
                    <td data-label={m.counterparty}>{item.counterparty || m.dash}</td>
                    <td className="num nowrap" data-label={m.amount}>
                      {formatMoney(item.amount, item.currency)}
                      {item.original ? <p className="muted">{formatMoney(item.original.amount, item.original.currency)} · {t.rateIs(item.original.currency, item.original.rate, item.currency, item.original.rateDate, item.original.rateSource)}</p> : null}
                    </td>
                    <td className="nowrap" data-label={m.occurredOn}>
                      {formatDate(item.occurredOn)}
                    </td>
                    <td className="nowrap" data-label={m.source}>
                      {item.sourceKind === "manual" ? m.manualEntry : item.sourceLabel}
                    </td>
                    <td className="nowrap" data-label={m.imported}>
                      {formatDateTime(item.importedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="sum">
            {m.shownTotal} {formatMoney(total, homeCurrency)}
          </p>
          {otherCurrencies ? <p className="muted">{t.otherCurrencies}</p> : null}
        </div>
      ) : null}
    </>
  );
  });
}

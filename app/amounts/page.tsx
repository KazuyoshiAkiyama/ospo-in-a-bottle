import Link from "next/link";
import { canWriteAmounts, listAmounts } from "@/src/server/amounts";
import { yearChoices } from "@/src/server/fiscal";
import { requireActor } from "@/src/server/page-actor";
import { getSettings } from "@/src/server/settings";
import { fiscalYearLabel, formatDate, formatDateTime, formatYen } from "@/src/shared/format";
import { CATEGORY_LABEL } from "@/src/shared/labels";

type Search = { fiscalYear?: string; category?: string; q?: string };

export default async function AmountsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await requireActor();
  const query = await searchParams;
  const settings = await getSettings();
  const years = yearChoices(settings, "search");
  const fiscalYear = query.fiscalYear ? Number(query.fiscalYear) : undefined;
  const { items, totalJpy } = await listAmounts({
    fiscalYear: Number.isInteger(fiscalYear) ? fiscalYear : undefined,
    category: query.category,
    q: query.q,
  });
  return (
    <>
      <div className="page-head">
        <div>
          <h1>金額</h1>
          <p className="lede">会計から受け取った協賛・展示の金額です。予算の消化はここでは扱いません。</p>
        </div>
        {canWriteAmounts(actor) ? (
          <div className="form-actions">
            <Link className="btn" href="/amounts/new">
              手入力
            </Link>
            <Link className="btn primary" href="/amounts/import">
              CSV取込
            </Link>
          </div>
        ) : null}
      </div>
      <form className="filters card" style={{ margin: "16px 0" }} method="get">
        <div className="field">
          <label htmlFor="fiscalYear">年度</label>
          <select id="fiscalYear" name="fiscalYear" defaultValue={query.fiscalYear ?? ""}>
            <option value="">すべて</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {fiscalYearLabel(year)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="category">区分</label>
          <select id="category" name="category" defaultValue={query.category ?? ""}>
            <option value="">すべて</option>
            <option value="sponsor">協賛</option>
            <option value="exhibit">展示</option>
          </select>
        </div>
        <div className="field grow">
          <label htmlFor="q">キーワード</label>
          <input id="q" name="q" defaultValue={query.q ?? ""} placeholder="件名、相手先、伝票番号" />
        </div>
        <button className="btn primary" type="submit">
          検索
        </button>
      </form>
      {items.length === 0 ? <p className="muted">金額はまだありません。</p> : null}
      {items.length > 0 ? (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th className="nowrap">年度</th>
                  <th className="nowrap">区分</th>
                  <th>件名</th>
                  <th>相手先</th>
                  <th className="num nowrap">金額</th>
                  <th className="nowrap">発生日</th>
                  <th className="nowrap">出典</th>
                  <th className="nowrap">取込</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="nowrap" data-label="年度">{fiscalYearLabel(item.fiscalYear)}</td>
                    <td className="nowrap" data-label="区分">{CATEGORY_LABEL[item.category]}</td>
                    <td data-label="件名">{item.title}</td>
                    <td data-label="相手先">{item.counterparty || "—"}</td>
                    <td className="num nowrap" data-label="金額">{formatYen(item.amountJpy)}</td>
                    <td className="nowrap" data-label="発生日">{formatDate(item.occurredOn)}</td>
                    <td className="nowrap" data-label="出典">{item.sourceLabel}</td>
                    <td className="nowrap" data-label="取込">{formatDateTime(item.importedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="sum">表示中の合計 {formatYen(totalJpy)}</p>
        </div>
      ) : null}
    </>
  );
}

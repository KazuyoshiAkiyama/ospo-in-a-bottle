import Link from "next/link";
import { Badge } from "@/components/badge";
import { ExportLinks } from "@/components/export-links";
import { canCreate, listApplications } from "@/src/server/applications";
import { yearChoices } from "@/src/server/fiscal";
import { requireActor } from "@/src/server/page-actor";
import { getSettings } from "@/src/server/settings";
import { listActiveUsers } from "@/src/server/users";
import { hasRole } from "@/src/server/workflow";
import { fiscalYearLabel, formatDateTime } from "@/src/shared/format";
import { STATUS_LABEL, TYPE_LABEL } from "@/src/shared/labels";

type Search = { status?: string; type?: string; applicant?: string; fiscalYear?: string; q?: string };

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await requireActor();
  const query = await searchParams;
  const settings = await getSettings();
  const years = yearChoices(settings, "search");
  const people = await listActiveUsers();
  const fiscalYear = query.fiscalYear ? Number(query.fiscalYear) : undefined;
  const items = await listApplications(actor, {
    status: query.status,
    type: query.type,
    applicantId: query.applicant,
    fiscalYear: Number.isInteger(fiscalYear) ? fiscalYear : undefined,
    q: query.q,
  });
  const canExport = hasRole(actor, "ospo") || hasRole(actor, "admin");
  const exportQuery = (format: string) => {
    const params = new URLSearchParams({ format });
    if (query.status) params.set("status", query.status);
    if (query.type) params.set("type", query.type);
    if (query.applicant) params.set("applicant", query.applicant);
    if (query.fiscalYear) params.set("fiscalYear", query.fiscalYear);
    if (query.q) params.set("q", query.q);
    return `/api/applications/export?${params.toString()}`;
  };

  return (
    <>
      <div className="page-head">
        <h1>申請</h1>
        {canCreate(actor) ? (
          <Link className="btn primary" href="/applications/new">
            新しい申請
          </Link>
        ) : null}
      </div>
      {canExport ? (
        <>
          <p className="muted">書き出しにメールアドレスは含めません。</p>
          <ExportLinks
            links={[
              { href: exportQuery("xlsx"), label: "Excel" },
              { href: exportQuery("csv"), label: "CSV" },
              { href: exportQuery("json"), label: "JSON" },
            ]}
          />
        </>
      ) : null}
      <form className="filters card" style={{ margin: "16px 0" }} method="get">
        <div className="field">
          <label htmlFor="status">状態</label>
          <select id="status" name="status" defaultValue={query.status ?? ""}>
            <option value="">すべて</option>
            {Object.entries(STATUS_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="type">種別</label>
          <select id="type" name="type" defaultValue={query.type ?? ""}>
            <option value="">すべて</option>
            {Object.entries(TYPE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="applicant">申請者</label>
          <select id="applicant" name="applicant" defaultValue={query.applicant ?? ""}>
            <option value="">すべて</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </div>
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
        <div className="field grow">
          <label htmlFor="q">キーワード</label>
          <input id="q" name="q" defaultValue={query.q ?? ""} placeholder="件名や内容" />
        </div>
        <button className="btn primary" type="submit">
          検索
        </button>
      </form>
      {items.length === 0 ? <p className="muted">該当する申請はありません。</p> : null}
      {items.length > 0 ? (
        <div className="table-wrap card">
          <table>
            <thead>
              <tr>
                <th>件名</th>
                <th className="nowrap">種別</th>
                <th className="nowrap">申請者</th>
                <th className="nowrap">年度</th>
                <th className="nowrap">状態</th>
                <th className="nowrap">更新</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td data-label="件名">
                    <Link className="rowlink" href={`/applications/${item.id}`}>
                      {item.title}
                    </Link>
                  </td>
                  <td className="nowrap" data-label="種別">{item.typeLabel}</td>
                  <td className="nowrap" data-label="申請者">{item.applicantName}</td>
                  <td className="nowrap" data-label="年度">{fiscalYearLabel(item.fiscalYear)}</td>
                  <td className="nowrap" data-label="状態">
                    <Badge status={item.status}>{item.statusLabel}</Badge>
                  </td>
                  <td className="nowrap" data-label="更新">{formatDateTime(item.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

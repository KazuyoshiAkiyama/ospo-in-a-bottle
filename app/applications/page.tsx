// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge } from "@/components/badge";
import { ExportLinks } from "@/components/export-links";
import { can } from "@/src/server/authorize";
import { canCreate, listApplications } from "@/src/server/applications";
import { yearChoices } from "@/src/server/fiscal";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { getSettings } from "@/src/server/settings";
import { listActiveUsers } from "@/src/server/users";
import { formatDateTime } from "@/src/shared/format";
import { STATUS_LABEL, TYPE_LABEL } from "@/src/shared/labels";
import { noticeText } from "@/src/shared/notice";
import { messages, statusLabel, typeLabel } from "@/src/shared/messages";
import { PersonName } from "@/components/person-name";
import { listNotes, qualifiedUserIds } from "@/src/server/prereview";
import { QueueSwitch } from "@/components/queue-switch";
import { reviewsApplications } from "@/src/shared/navigation";

type Search = { status?: string; type?: string; applicant?: string; fiscalYear?: string; q?: string; queue?: string };

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const m = messages(locale);
  const query = await searchParams;
  const settings = await getSettings();
  const years = yearChoices(settings, "search");
  const people = await listActiveUsers();
  const fiscalYear = query.fiscalYear ? Number(query.fiscalYear) : undefined;
  const reviewer = reviewsApplications(actor.capabilities);
  const queue = query.queue === "review";
  if (queue && !reviewer) redirect("/applications");
  const items = await listApplications(actor, {
    status: query.status,
    type: query.type,
    applicantId: query.applicant,
    fiscalYear: Number.isInteger(fiscalYear) ? fiscalYear : undefined,
    q: query.q,
    review: queue,
  });
  const earlier = (await listNotes(actor)).length > 0;
  const qualified = await qualifiedUserIds();
  const canExport = can(actor, "export.run");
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
        <h1>{m.navRequests}</h1>
        {canCreate(actor) ? (
          <Link className="btn primary" href="/applications/new">
            {m.newApplication}
          </Link>
        ) : null}
      </div>
      {reviewer ? <QueueSwitch queue={queue} locale={locale} /> : null}
      {canExport && !queue ? (
        <>
          <p className="muted">{m.exportNote}</p>
          <ExportLinks
            links={[
              { href: exportQuery("xlsx"), label: m.exportExcel },
              { href: exportQuery("csv"), label: m.exportCsv },
              { href: exportQuery("json"), label: m.exportJson },
            ]}
          />
        </>
      ) : null}
      <form className="filters card" style={{ margin: "16px 0" }} method="get">
        {queue ? <input type="hidden" name="queue" value="review" /> : null}
        <div className="field">
          <label htmlFor="status">{m.status}</label>
          <select id="status" name="status" defaultValue={query.status ?? ""}>
            <option value="">{m.all}</option>
            {Object.keys(STATUS_LABEL).map((value) => (
              <option key={value} value={value}>
                {statusLabel(value, locale)}
              </option>
            ))}
            <option value="notice">{noticeText(locale).filed}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="type">{m.type}</label>
          <select id="type" name="type" defaultValue={query.type ?? ""}>
            <option value="">{m.all}</option>
            {Object.keys(TYPE_LABEL).map((value) => (
              <option key={value} value={value}>
                {typeLabel(value, locale)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="applicant">{m.applicant}</label>
          <select id="applicant" name="applicant" defaultValue={query.applicant ?? ""}>
            <option value="">{m.all}</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </div>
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
        <div className="field grow">
          <label htmlFor="q">{m.keyword}</label>
          <input id="q" name="q" defaultValue={query.q ?? ""} placeholder={m.keywordPlaceholder} />
        </div>
        <button className="btn primary" type="submit">
          {m.search}
        </button>
      </form>
      {items.length === 0 ? <p className="muted">{m.noMatches}</p> : null}
      {earlier ? <p><Link href="/contribution-notes">{noticeText(locale).earlier}</Link></p> : null}
      {items.length > 0 ? (
        <div className="table-wrap card">
          <table>
            <thead>
              <tr>
                <th>{m.title}</th>
                <th className="nowrap">{m.type}</th>
                <th className="nowrap">{m.applicant}</th>
                <th className="nowrap">{m.year}</th>
                <th className="nowrap">{m.status}</th>
                <th className="nowrap">{m.updated}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td data-label={m.title}>
                    <Link className="rowlink" href={`/applications/${item.id}`}>
                      {item.title}
                    </Link>
                  </td>
                  <td className="nowrap" data-label={m.type}>{typeLabel(item.type, locale)}</td>
                  <td className="nowrap" data-label={m.applicant}>
                    <PersonName name={item.applicantName} qualified={qualified.has(item.applicantId)} locale={locale} />
                  </td>
                  <td className="nowrap" data-label={m.year}>{m.fiscalYear(item.fiscalYear)}</td>
                  <td className="nowrap" data-label={m.status}>
                    <Badge status={item.status}>{statusLabel(item.status, locale)}</Badge>
                    {item.notice ? <p className="muted">{noticeText(locale).filed}</p> : null}
                    {item.notice?.spotCheck ? <p className="muted">{noticeText(locale).spotCheck}</p> : null}
                  </td>
                  <td className="nowrap" data-label={m.updated}>{formatDateTime(item.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
  });
}

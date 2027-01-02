// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { PersonName } from "@/components/person-name";
import { can } from "@/src/server/authorize";
import { loadInquiryCategories } from "@/src/server/config";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { qualifiedUserIds } from "@/src/server/prereview";
import { listTickets } from "@/src/server/tickets";
import { formatDateTime } from "@/src/shared/format";
import { messages, ticketStatusLabel } from "@/src/shared/messages";
import { requestMessages } from "@/src/shared/request-messages";
import { TICKET_STATUSES } from "@/src/shared/ticket-rooms";

type Search = { status?: string; category?: string; q?: string; forwarded?: string };

export default async function TicketsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const m = messages(locale);
    const t = requestMessages(locale);
    const query = await searchParams;
    const needle = (query.q ?? "").trim().toLowerCase();
    const tickets = (await listTickets(actor, query.status)).filter(
      (ticket) => (!query.category || ticket.category === query.category) && (!query.forwarded || ticket.forwarded) && `${ticket.title}\n${ticket.body}\n${ticket.requesterName}`.toLowerCase().includes(needle),
    );
    const qualified = await qualifiedUserIds();
    const categories = loadInquiryCategories().map((item) => ({ id: item.id, label: item.label[locale] }));
    return (
      <>
        <div className="page-head">
          <h1>{t.ticketList}</h1>
          {can(actor, "ticket.create") ? (
            <Link className="btn primary" href="/tickets/new">
              {t.newTicket}
            </Link>
          ) : null}
        </div>
        <form className="filters card" style={{ margin: "16px 0" }} method="get">
          <div className="field">
            <label htmlFor="status">{m.status}</label>
            <select id="status" name="status" defaultValue={query.status ?? ""}>
              <option value="">{m.all}</option>
              {TICKET_STATUSES.map((value) => (
                <option key={value} value={value}>{ticketStatusLabel(value, locale)}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="category">{m.inquiryCategory}</label>
            <select id="category" name="category" defaultValue={query.category ?? ""}>
              <option value="">{m.all}</option>
              {categories.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </div>
          <div className="field grow">
            <label htmlFor="q">{m.keyword}</label>
            <input id="q" name="q" defaultValue={query.q ?? ""} />
          </div>
          <label className="check">
            <input type="checkbox" name="forwarded" value="1" defaultChecked={Boolean(query.forwarded)} />
            {t.forwardedToMe}
          </label>
          <button className="btn primary" type="submit">{m.search}</button>
        </form>
        {tickets.length === 0 ? <p className="muted">{Object.values(query).some(Boolean) ? m.noMatches : m.emptyTickets}</p> : null}
        {tickets.length > 0 ? (
          <div className="table-wrap card">
            <table>
              <thead>
                <tr>
                  <th>{m.title}</th>
                  <th>{m.inquiryCategory}</th>
                  <th>{m.status}</th>
                  <th>{m.requester}</th>
                  <th>{m.assignee}</th>
                  <th>{m.updated}</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((ticket) => (
                  <tr key={ticket.id}>
                    <td data-label={m.title}>
                      <Link className="rowlink" href={`/tickets/${ticket.id}`}>{ticket.title}</Link>
                    </td>
                    <td data-label={m.inquiryCategory}>{categories.find((item) => item.id === ticket.category)?.label ?? ticket.category}</td>
                    <td data-label={m.status}>
                      {ticketStatusLabel(ticket.status, locale)}
                      {ticket.forwarded ? <p className="muted">{t.forwardedToMe}</p> : null}
                    </td>
                    <td data-label={m.requester}>
                      <PersonName name={ticket.requesterName} qualified={qualified.has(ticket.requesterId)} locale={locale} />
                    </td>
                    <td data-label={m.assignee}>{ticket.assigneeName || m.dash}</td>
                    <td className="nowrap" data-label={m.updated}>{formatDateTime(ticket.updatedAt)}</td>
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

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { PersonName } from "@/components/person-name";
import { qualifiedUserIds } from "@/src/server/prereview";
import { InfoTip } from "@/components/info-tip";
import { TicketForm } from "@/components/ticket-forms";
import { can } from "@/src/server/authorize";
import { loadInquiryCategories } from "@/src/server/config";
import { getLocale } from "@/src/server/locale";
import { moduleEnabled } from "@/src/server/modules";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { listTickets } from "@/src/server/tickets";
import { messages, ticketStatusLabel } from "@/src/shared/messages";

export default async function TicketsPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const m = messages(locale);
  const tickets = await listTickets(actor);
  const qualified = await qualifiedUserIds();
  const categories = loadInquiryCategories().map((item) => ({
    id: item.id,
    label: item.label[locale],
    example: item.example?.[locale] ?? "",
  }));
  return (
    <>
      <div className="heading-row">
        <h1>{m.tickets}</h1>
        {moduleEnabled("requests") ? <InfoTip text={m.ticketsLede} /> : null}
      </div>
      {can(actor, "ticket.create") ? (
        <div style={{ marginTop: 16 }}>
          <TicketForm categories={categories} />
        </div>
      ) : null}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>{m.list}</h2>
        {tickets.length === 0 ? <p className="muted">{m.emptyTickets}</p> : null}
        {tickets.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{m.title}</th>
                  <th>{m.inquiryCategory}</th>
                  <th>{m.status}</th>
                  <th>{m.requester}</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((ticket) => (
                  <tr key={ticket.id}>
                    <td data-label={m.title}>
                      <Link href={`/tickets/${ticket.id}`}>{ticket.title}</Link>
                    </td>
                    <td data-label={m.inquiryCategory}>
                      {categories.find((item) => item.id === ticket.category)?.label ?? ticket.category}
                    </td>
                    <td data-label={m.status}>{ticketStatusLabel(ticket.status, locale)}</td>
                    <td data-label={m.requester}>
                      <PersonName name={ticket.requesterName} qualified={qualified.has(ticket.requesterId)} locale={locale} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </>
  );
  });
}

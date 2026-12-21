import Link from "next/link";
import { TicketForm } from "@/components/ticket-forms";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { listTickets } from "@/src/server/tickets";
import { hasRole } from "@/src/server/workflow";
import { messages, ticketStatusLabel } from "@/src/shared/messages";

export default async function TicketsPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const m = messages(locale);
  const tickets = await listTickets(actor);
  const canOpen = hasRole(actor, "developer") || hasRole(actor, "admin");
  return (
    <>
      <h1>{m.tickets}</h1>
      <p className="lede">{m.ticketsLede}</p>
      {canOpen ? (
        <div style={{ marginTop: 16 }}>
          <TicketForm />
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
                    <td data-label={m.status}>{ticketStatusLabel(ticket.status, locale)}</td>
                    <td data-label={m.requester}>{ticket.requesterName}</td>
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

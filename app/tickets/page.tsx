import Link from "next/link";
import { TicketForm } from "@/components/ticket-forms";
import { requireActor } from "@/src/server/page-actor";
import { listTickets } from "@/src/server/tickets";
import { hasRole } from "@/src/server/workflow";

export default async function TicketsPage() {
  const actor = await requireActor();
  const tickets = await listTickets(actor);
  const canOpen = hasRole(actor, "developer") || hasRole(actor, "admin");
  return (
    <>
      <h1>問い合わせ</h1>
      <p className="lede">申請にするか迷うときは、まず問い合わせます。OSPO が下書きに変換できます。</p>
      {canOpen ? (
        <div style={{ marginTop: 16 }}>
          <TicketForm />
        </div>
      ) : null}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>一覧</h2>
        {tickets.length === 0 ? <p className="muted">まだ問い合わせがありません。</p> : null}
        {tickets.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>件名</th>
                  <th>状態</th>
                  <th>依頼者</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((ticket) => (
                  <tr key={ticket.id}>
                    <td>
                      <Link href={`/tickets/${ticket.id}`}>{ticket.title}</Link>
                    </td>
                    <td>{ticket.statusLabel}</td>
                    <td>{ticket.requesterName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </>
  );
}

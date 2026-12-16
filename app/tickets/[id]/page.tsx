import Link from "next/link";
import { notFound } from "next/navigation";
import { TicketActions } from "@/components/ticket-forms";
import { loadTicketConversion } from "@/src/server/config";
import { AppError } from "@/src/server/errors";
import { requireActor } from "@/src/server/page-actor";
import { TICKET_TARGETS, getTicket } from "@/src/server/tickets";
import { hasRole } from "@/src/server/workflow";

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { id } = await params;
  try {
    const ticket = await getTicket(actor, id);
    const ospo = hasRole(actor, "ospo") || hasRole(actor, "admin");
    const file = loadTicketConversion();
    const targets = TICKET_TARGETS.map(([targetId, label]) => ({
      id: targetId,
      label,
      enabled: file.targets[targetId]?.enabled === true,
    }));
    return (
      <>
        <p className="eyebrow">
          <Link href="/tickets">問い合わせ</Link>
        </p>
        <h1>{ticket.title}</h1>
        <p className="lede">
          {ticket.statusLabel} · {ticket.requesterName}
          {ticket.assigneeName ? ` · 担当 ${ticket.assigneeName}` : ""}
        </p>
        <section className="card" style={{ marginTop: 16 }}>
          <p>{ticket.body}</p>
          {ticket.relatedRepoUrl ? <p className="muted">{ticket.relatedRepoUrl}</p> : null}
          {ticket.answer ? (
            <>
              <h2>回答</h2>
              <p>{ticket.answer}</p>
            </>
          ) : null}
          {ticket.targetUrl ? (
            <p>
              <Link href={ticket.targetUrl}>変換した下書きを開く</Link>
            </p>
          ) : null}
        </section>
        {ospo ? (
          <div style={{ marginTop: 16 }}>
            <TicketActions ticketId={ticket.id} status={ticket.status} targets={targets} />
          </div>
        ) : null}
      </>
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  }
}

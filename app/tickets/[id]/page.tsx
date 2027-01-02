// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { PersonName } from "@/components/person-name";
import { qualifiedUserIds } from "@/src/server/prereview";
import { notFound } from "next/navigation";
import { TicketTalkPanels } from "@/components/ticket-talk";
import { listActiveUsers } from "@/src/server/users";
import { ticketTalk } from "@/src/server/ticket-talk";
import { TicketActions } from "@/components/ticket-forms";
import { can } from "@/src/server/authorize";
import { loadInquiryCategories, loadTicketConversion } from "@/src/server/config";
import { AppError } from "@/src/server/errors";
import { getLocale } from "@/src/server/locale";
import { inDisabledModule } from "@/src/server/modules";
import { requireActor } from "@/src/server/page-actor";
import { getTicket, openTicketTargets } from "@/src/server/tickets";
import { messages, ticketStatusLabel, ticketTargetLabel } from "@/src/shared/messages";

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const locale = await getLocale();
  const m = messages(locale);
  const { id } = await params;
  try {
    const ticket = await getTicket(actor, id);
    const talk = await ticketTalk(actor, id);
    const handles = can(actor, "ticket.manage") && (!ticket.isReport || can(actor, "community.reports.read"));
    const people = handles ? (await listActiveUsers()).filter((person) => person.id !== ticket.requesterId).map(({ id: userId, name }) => ({ id: userId, name })) : null;
    const file = loadTicketConversion();
    const targets = openTicketTargets().map((targetId) => ({
      id: targetId,
      label: ticketTargetLabel(targetId, locale),
      enabled: file.targets[targetId]?.enabled === true,
    }));
    return (
      <>
        <p className="eyebrow">
          <Link href="/tickets">{m.tickets}</Link>
        </p>
        <h1>{ticket.title}</h1>
        <p className="meta">
          <span>{ticketStatusLabel(ticket.status, locale)}</span>
          <span>{loadInquiryCategories().find((item) => item.id === ticket.category)?.label[locale] ?? ticket.category}</span>
          {ticket.requesterName ? <PersonName name={ticket.requesterName} qualified={(await qualifiedUserIds()).has(ticket.requesterId)} locale={locale} /> : null}
          {ticket.assigneeName ? (
            <span>
              {m.assignee} {ticket.assigneeName}
            </span>
          ) : null}
        </p>
        <section className="card" style={{ marginTop: 16 }}>
          <p>{ticket.contentHidden ? m.ticketReportHidden : ticket.body}</p>
          {ticket.relatedRepoUrl ? <p className="muted">{ticket.relatedRepoUrl}</p> : null}
          {ticket.answer ? (
            <>
              <h2>{m.answer}</h2>
              <p>{ticket.answer}</p>
            </>
          ) : null}
          {ticket.targetUrl && !inDisabledModule(ticket.targetUrl) ? (
            <p>
              <Link href={ticket.targetUrl}>{m.openDraft}</Link>
            </p>
          ) : null}
        </section>
        {handles ? (
          <div style={{ marginTop: 16 }}>
            <TicketActions ticketId={ticket.id} status={ticket.status} targets={can(actor, "application.create.on_behalf") && !ticket.isReport ? targets : []} />
          </div>
        ) : null}
        {talk.rooms.length > 0 ? <TicketTalkPanels ticketId={ticket.id} rooms={talk.rooms} recipients={talk.recipients} people={people} /> : null}
      </>
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    console.error(error instanceof Error ? error.message : "ticket page failed");
    return <p>{m.errorTitle}</p>;
  }
}

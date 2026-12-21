import Link from "next/link";
import { notFound } from "next/navigation";
import { EventActions } from "@/components/event-forms";
import { AppError } from "@/src/server/errors";
import { getEvent } from "@/src/server/events";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { hasRole } from "@/src/server/workflow";
import { eventStatusLabel, messages } from "@/src/shared/messages";

export default async function EventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const m = messages(locale);
  const { id } = await params;
  const event = await getEvent(actor, id).catch((error: unknown) => {
    if (error instanceof AppError && error.status === 404) return null;
    throw error;
  });
  if (!event) notFound();
  const ospo = hasRole(actor, "ospo") || hasRole(actor, "admin");
  const canApply = event.status === "published" && (hasRole(actor, "developer") || hasRole(actor, "admin"));
  return (
    <>
      <p className="eyebrow">
        <Link href="/events">{m.events}</Link>
      </p>
      <h1>{event.title}</h1>
      <p className="meta">
        <span>{eventStatusLabel(event.status, locale)}</span>
        <span>{m.fiscalYear(event.fiscalYear)}</span>
        {event.startsOn ? <span>{event.startsOn}</span> : null}
        {event.location ? <span>{event.location}</span> : null}
      </p>
      <p>
        <a href={event.url}>{event.url}</a>
      </p>
      {event.recommendedByName ? (
        <p className="muted">
          {m.recommendedBy}: {event.recommendedByName}
        </p>
      ) : null}
      {ospo ? <EventActions eventId={event.id} status={event.status} /> : null}
      {canApply ? (
        <div className="choices" style={{ marginTop: 16 }}>
          <Link className="choice" href={`/applications/new?type=event_attendance&eventId=${event.id}`}>
            <strong>{m.applyAttendance}</strong>
            <span className="muted">{m.applyAttendanceHint}</span>
          </Link>
          <Link className="choice" href={`/applications/new?type=event_talk&eventId=${event.id}`}>
            <strong>{m.applyTalk}</strong>
            <span className="muted">{m.applyTalkHint}</span>
          </Link>
          <Link className="choice" href={`/applications/new?type=sponsorship&eventId=${event.id}`}>
            <strong>{m.applySponsor}</strong>
            <span className="muted">{m.applySponsorHint}</span>
          </Link>
        </div>
      ) : null}
    </>
  );
  });
}

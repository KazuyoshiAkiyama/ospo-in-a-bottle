import Link from "next/link";
import { notFound } from "next/navigation";
import { EventActions } from "@/components/event-forms";
import { AppError } from "@/src/server/errors";
import { getEvent } from "@/src/server/events";
import { requireActor } from "@/src/server/page-actor";
import { fiscalYearLabel } from "@/src/shared/format";
import { hasRole } from "@/src/server/workflow";

export default async function EventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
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
        <Link href="/events">イベント</Link>
      </p>
      <h1>{event.title}</h1>
      <p className="muted">
        {event.statusLabel} · {fiscalYearLabel(event.fiscalYear)}
        {event.startsOn ? ` · ${event.startsOn}` : ""}
        {event.location ? ` · ${event.location}` : ""}
      </p>
      <p>
        <a href={event.url}>{event.url}</a>
      </p>
      {event.recommendedByName ? <p className="muted">推薦: {event.recommendedByName}</p> : null}
      {ospo ? <EventActions eventId={event.id} status={event.status} /> : null}
      {canApply ? (
        <div className="choices" style={{ marginTop: 16 }}>
          <Link className="choice" href={`/applications/new?type=event_attendance&eventId=${event.id}`}>
            <strong>参加を申請</strong>
            <span className="muted">イベントの情報を引き継ぎます</span>
          </Link>
          <Link className="choice" href={`/applications/new?type=event_talk&eventId=${event.id}`}>
            <strong>登壇を申請</strong>
            <span className="muted">発表のタイトルと概要を書きます</span>
          </Link>
          <Link className="choice" href={`/applications/new?type=sponsorship&eventId=${event.id}`}>
            <strong>スポンサー・展示</strong>
            <span className="muted">協賛か展示かを選びます</span>
          </Link>
        </div>
      ) : null}
    </>
  );
}

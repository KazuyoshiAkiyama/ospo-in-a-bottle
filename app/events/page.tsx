import Link from "next/link";
import { EventRecommendForm } from "@/components/event-forms";
import { listEvents } from "@/src/server/events";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { hasRole } from "@/src/server/workflow";
import { eventStatusLabel, messages } from "@/src/shared/messages";

export default async function EventsPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const m = messages(locale);
  const events = await listEvents(actor);
  const ospo = hasRole(actor, "ospo") || hasRole(actor, "admin");
  const developer = hasRole(actor, "developer") || hasRole(actor, "admin");
  return (
    <>
      <h1>{m.events}</h1>
      <p className="lede">{m.eventsLede}</p>
      {ospo || developer ? (
        <div style={{ marginTop: 16 }}>
          <EventRecommendForm publish={ospo} />
        </div>
      ) : null}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>{m.list}</h2>
        {events.length === 0 ? <p className="muted">{m.empty}</p> : null}
        {events.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{m.events}</th>
                  <th>{m.status}</th>
                  <th>{m.date}</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id}>
                    <td data-label={m.events}>
                      <Link href={`/events/${event.id}`}>{event.title}</Link>
                    </td>
                    <td data-label={m.status}>{eventStatusLabel(event.status, locale)}</td>
                    <td data-label={m.date}>{event.startsOn || m.dash}</td>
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

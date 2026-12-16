import Link from "next/link";
import { EventRecommendForm } from "@/components/event-forms";
import { listEvents } from "@/src/server/events";
import { requireActor } from "@/src/server/page-actor";
import { hasRole } from "@/src/server/workflow";

export default async function EventsPage() {
  const actor = await requireActor();
  const events = await listEvents(actor);
  const ospo = hasRole(actor, "ospo") || hasRole(actor, "admin");
  const developer = hasRole(actor, "developer") || hasRole(actor, "admin");
  return (
    <>
      <h1>イベント</h1>
      <p className="lede">公開されたイベントから、参加・登壇・スポンサーの申請を始めます。</p>
      {ospo || developer ? (
        <div style={{ marginTop: 16 }}>
          <EventRecommendForm publish={ospo} />
        </div>
      ) : null}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>一覧</h2>
        {events.length === 0 ? <p className="muted">まだイベントがありません。</p> : null}
        {events.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>イベント</th>
                  <th>状態</th>
                  <th>開催日</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id}>
                    <td>
                      <Link href={`/events/${event.id}`}>{event.title}</Link>
                    </td>
                    <td>{event.statusLabel}</td>
                    <td>{event.startsOn || "—"}</td>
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

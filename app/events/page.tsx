// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { EventBoard, type BoardEvent } from "@/components/event-board";
import { EventRecommendForm } from "@/components/event-forms";
import { can } from "@/src/server/authorize";
import { listMyCfpDrafts } from "@/src/server/cfp";
import { listEventCatalog, type CatalogEvent } from "@/src/server/event-board";
import { moduleEnabled } from "@/src/server/modules";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { cfpResultLabel, eventMessages } from "@/src/shared/event-messages";
import { eventStatusLabel, messages } from "@/src/shared/messages";

export const dynamic = "force-dynamic";

export default async function EventsPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const m = messages(locale);
    const em = eventMessages(locale);
    const catalog = await listEventCatalog(actor);
    const manages = can(actor, "events.manage");
    const cfp = moduleEnabled("events") && (can(actor, "cfp.write.own") || can(actor, "cfp.comment"));
    const drafts = cfp ? await listMyCfpDrafts(actor) : [];
    const toBoard = (event: CatalogEvent): BoardEvent => ({
      id: event.id,
      href: `/events/${event.id}`,
      title: event.title,
      status: event.status,
      statusLabel: eventStatusLabel(event.status, locale),
      startsOn: event.startsOn,
      endsOn: event.endsOn,
      location: event.location,
      organizer: event.organizer,
      format: event.format,
      cfpDeadline: event.cfpDeadline,
      myState: event.myState,
      hasCfpDraft: Boolean(event.cfpDraftId),
    });
    const all = [...catalog.upcoming, ...catalog.past];
    const listed = all.filter((event) => event.status === "published" || event.status === "archived");
    const candidates = all.filter((event) => event.status !== "published" && event.status !== "archived");
    return (
      <>
        <h1>{m.navEvents}</h1>
        <EventBoard events={listed.map(toBoard)} today={catalog.today} />

        {candidates.length > 0 ? (
          <section className="card" style={{ marginTop: 24 }}>
            <h2>{em.candidates}</h2>
            <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {candidates.map((event) => (
                <li key={event.id} className="ev-progress-item">
                  <Link href={`/events/${event.id}`}>{event.title}</Link>
                  <span className="ev-chip">{eventStatusLabel(event.status, locale)}</span>
                  {event.recommendedByName ? <span className="muted">{event.recommendedByName}</span> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {cfp ? (
          <section className="card" style={{ marginTop: 16 }}>
            <h2>{em.myCfp}</h2>
            {drafts.length === 0 ? <p className="muted">{em.noCfp}</p> : null}
            <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {drafts.map((draft) => (
                <li key={draft.id} className="ev-progress-item">
                  <Link href={`/cfp/${draft.id}`}>{draft.title || draft.eventTitle}</Link>
                  <span className="muted">{draft.eventTitle}</span>
                  <span className="ev-chip">{cfpResultLabel(draft.result, locale)}</span>
                  {draft.relation === "shared" ? <span className="ev-chip">{em.draftOf(draft.ownerName)}</span> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {can(actor, "events.recommend") ? (
          <details className="card" style={{ marginTop: 16 }}>
            <summary style={{ cursor: "pointer", fontWeight: 600, minHeight: 44, display: "flex", alignItems: "center" }}>
              {manages ? m.eventPublish : m.eventRecommend}
            </summary>
            <div style={{ marginTop: 12 }}>
              <EventRecommendForm publish={manages} />
            </div>
          </details>
        ) : null}
      </>
    );
  });
}

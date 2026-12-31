// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { PersonName } from "@/components/person-name";
import { qualifiedUserIds } from "@/src/server/prereview";
import { notFound } from "next/navigation";
import { Badge } from "@/components/badge";
import { EventCatalogSettings, EventRequestButtons } from "@/components/event-detail-actions";
import { BoardGlyph, CfpCountdown, DateBlock, MyStateChip } from "@/components/event-board";
import { formatGlyph } from "@/src/shared/event-catalog";
import { EventActions } from "@/components/event-forms";
import { ExternalLink } from "@/components/external-link";
import { InfoTip } from "@/components/info-tip";
import { can } from "@/src/server/authorize";
import { AppError } from "@/src/server/errors";
import { getEventCatalogEntry, getEventOrganizerView } from "@/src/server/event-board";
import { moduleEnabled } from "@/src/server/modules";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { tokyoToday } from "@/src/server/training";
import { cfpResultLabel, eventMessages, formatLabel } from "@/src/shared/event-messages";
import { eventStatusLabel, messages, statusLabel, typeLabel } from "@/src/shared/messages";

export const dynamic = "force-dynamic";

const ORDER = ["draft", "manager_review", "ospo_review", "legal_review", "approved", "completed"];

function Steps({ status }: { status: string }) {
  const index = status === "returned" ? 0 : ORDER.indexOf(status);
  return (
    <span className="ev-steps" aria-hidden="true">
      {[0, 1, 2, 3].map((step) => (
        <i key={step} className={status === "rejected" ? "bad" : index >= step + 1 || (step === 0 && index >= 0) ? "on" : ""} />
      ))}
    </span>
  );
}

export default async function EventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const m = messages(locale);
    const em = eventMessages(locale);
    const { id } = await params;
    const event = await getEventCatalogEntry(actor, id).catch((error: unknown) => {
      if (error instanceof AppError && error.status === 404) return null;
      throw error;
    });
    if (!event) notFound();
    const manages = can(actor, "events.manage");
    const qualified = await qualifiedUserIds();
    const canApply = event.status === "published" && !event.past && can(actor, "events.apply");
    const cfp = moduleEnabled("cfp") && can(actor, "cfp.write.own");
    const today = tokyoToday();
    const organizer = can(actor, "events.organizer.read") ? await getEventOrganizerView(actor, event.id) : null;
    const open = (type: string) => event.myApplications.find((app) => app.type === type && app.status !== "rejected")?.id ?? null;
    const fmt = formatLabel(event.format, locale);
    return (
      <>
        <p className="eyebrow">
          <Link href="/events">{m.navEvents}</Link>
        </p>
        <div className="ev-hero">
          <DateBlock date={event.startsOn} locale={locale} />
          <div>
            <h1>{event.title}</h1>
            <p className="ev-card-chips" style={{ marginTop: 8 }}>
              <span className="ev-chip">{eventStatusLabel(event.status, locale)}</span>
              {event.location || fmt ? (
                <span className="ev-chip">
                  <BoardGlyph name={formatGlyph(event.format)} />
                  {[event.location, fmt && fmt !== event.location ? fmt : ""].filter(Boolean).join(" · ")}
                </span>
              ) : null}
              <CfpCountdown deadline={event.cfpDeadline} open={event.cfpOpen} today={today} />
              <MyStateChip state={event.myState} />
            </p>
          </div>
        </div>
        <p style={{ marginTop: 12 }}>
          <ExternalLink href={event.url}>{event.url}</ExternalLink>
          {event.organizer ? <span className="muted"> · {event.organizer}</span> : null}
        </p>
        {event.recommendedByName ? (
          <p className="muted">
            {m.recommendedBy}: <PersonName name={event.recommendedByName} qualified={qualified.has(event.recommendedBy ?? "")} locale={locale} />
          </p>
        ) : null}
        {manages ? <EventActions eventId={event.id} status={event.status} /> : null}

        <EventRequestButtons
          eventId={event.id}
          canApply={canApply}
          cfpEnabled={cfp}
          cfpDraftId={event.cfpDraftId}
          attendanceId={open("event_attendance")}
          talkId={open("event_talk")}
        />
        {canApply ? (
          <p style={{ marginTop: 8 }}>
            <Link className="muted" href={`/applications/new?type=sponsorship&eventId=${event.id}`}>{m.applySponsor}</Link>
          </p>
        ) : null}

        {event.myApplications.length > 0 ? (
          <section className="card ev-progress">
            <div className="heading-row">
              <h2 style={{ margin: 0 }}>{em.progress}</h2>
              <InfoTip text={em.statusTip} />
            </div>
            {event.myApplications.map((app) => (
              <div className="ev-progress-item" key={app.id}>
                <BoardGlyph name={app.type === "event_talk" ? "mic" : "ticket"} />
                <Link href={`/applications/${app.id}`}>{typeLabel(app.type, locale)}</Link>
                <Steps status={app.status} />
                <Badge status={app.status}>{statusLabel(app.status, locale)}</Badge>
              </div>
            ))}
          </section>
        ) : null}

        {manages ? (
          <EventCatalogSettings
            eventId={event.id}
            format={event.format}
            cfpUrl={event.cfpUrl}
            cfpDeadline={event.cfpDeadline}
            endsOn={event.endsOn}
            limits={event.cfpLimits}
          />
        ) : null}

        {organizer ? (
          <section className="card" style={{ marginTop: 16 }}>
            <h2>
              <BoardGlyph name="people" /> {em.organizer}
            </h2>
            {(
              [
                [em.applicants, organizer.attendance],
                [em.speakers, organizer.talks],
                [em.sponsors, organizer.sponsors],
              ] as const
            ).map(([label, rows]) => (
              <div key={label} style={{ marginTop: 12 }}>
                <h3>
                  {label} <span className="count">{rows.length}</span>
                </h3>
                {rows.length > 0 ? (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>{em.person}</th>
                          <th>{m.status}</th>
                          <th>{em.details}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row) => (
                          <tr key={row.applicationId}>
                            <td data-label={em.person}>
                              <PersonName name={row.applicantName} qualified={qualified.has(row.applicantId)} locale={locale} />
                              {row.department ? <span className="muted"> · {row.department}</span> : null}
                            </td>
                            <td data-label={m.status}>
                              <Badge status={row.status}>{statusLabel(row.status, locale)}</Badge>
                            </td>
                            <td data-label={em.details}>
                              <Link href={`/applications/${row.applicationId}`}>{row.talkTitle || em.openRequest}</Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="muted">{m.empty}</p>
                )}
              </div>
            ))}
            {organizer.cfpDrafts.length > 0 ? (
              <div style={{ marginTop: 12 }}>
                <h3>
                  {em.cfpDraftsCol} <span className="count">{organizer.cfpDrafts.length}</span>
                </h3>
                <ul className="stack" style={{ listStyle: "none", padding: 0 }}>
                  {organizer.cfpDrafts.map((draft) => (
                    <li key={draft.draftId} className="ev-progress-item">
                      <Link href={`/cfp/${draft.draftId}`}>{draft.name}</Link>
                      <span>{draft.title}</span>
                      <span className="ev-chip">{cfpResultLabel(draft.result, locale)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        ) : null}
      </>
    );
  });
}

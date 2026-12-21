import Link from "next/link";
import { Badge } from "@/components/badge";
import { canCreate, listInbox, listInProgress, type ApplicationListItem } from "@/src/server/applications";
import { listInsightAlerts } from "@/src/server/insight";
import { getLocale } from "@/src/server/locale";
import { listNotices } from "@/src/server/notices";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { getQualification } from "@/src/server/prereview";
import { getSettings } from "@/src/server/settings";
import { listTickets } from "@/src/server/tickets";
import { describeTraining, tokyoToday } from "@/src/server/training";
import { sql } from "@/src/server/db";
import { formatDateTime } from "@/src/shared/format";
import { messages, noticeTitle, roleLabel, statusLabel, typeLabel, warningText } from "@/src/shared/messages";
import { isApplicant, isApprover, isStaff, REVIEW_STATUSES } from "@/src/shared/navigation";

function Queue({ items, locale }: { items: ApplicationListItem[]; locale: "ja" | "en" }) {
  const m = messages(locale);
  return (
    <div className="stack">
      {items.map((item) => (
        <Link key={item.id} className="queue-card" href={`/applications/${item.id}`}>
          <Badge status={item.status}>{statusLabel(item.status, locale)}</Badge>
          <strong>{item.title}</strong>
          <span className="meta">
            <span>{typeLabel(item.type, locale)}</span>
            <span>{item.applicantName}</span>
            <span>{m.fiscalYear(item.fiscalYear)}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}

export default async function HomePage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const settings = await getSettings();
    const m = messages(locale);
    const applicant = isApplicant(actor.roles);
    const approver = isApprover(actor.roles);
    const staff = isStaff(actor.roles);
    const [inbox, progress, notices, alerts, tickets] = await Promise.all([
      listInbox(actor),
      applicant ? listInProgress(actor) : Promise.resolve([]),
      listNotices(actor),
      staff ? listInsightAlerts() : Promise.resolve([]),
      staff ? listTickets(actor) : Promise.resolve([]),
    ]);
    const reviews = inbox.filter((item) => (REVIEW_STATUSES as readonly string[]).includes(item.status));
    const attention = inbox.filter((item) => item.status === "draft" || item.status === "returned");
    const openTickets = tickets.filter((ticket) => ticket.status === "new" || ticket.status === "in_progress");
    let fastRoute = false;
    let trainingDue = false;
    if (applicant && !staff) {
      const qualification = await getQualification(actor.id);
      fastRoute = settings.prereview.fastRouteEnabled && qualification?.effectiveStatus === "qualified";
      const training = await describeTraining(
        { query: sql },
        {
          userId: actor.id,
          applicationId: "00000000-0000-4000-8000-000000000000",
          type: "publication",
          renewedFrom: null,
          settings,
          today: tokyoToday(),
        },
      );
      trainingDue = training.state === "missing" || training.state === "expired";
    }
    const showLauncher = applicant && !staff && !approver;

    return (
      <>
        <div className="page-head">
          <div>
            <p className="eyebrow">{actor.roles.map((role) => roleLabel(role, locale)).join(" ")}</p>
            <h1>
              {actor.name}
              {m.honorific}
            </h1>
          </div>
          {canCreate(actor) && !showLauncher ? (
            <Link className="btn primary" href="/applications/new">
              {m.navAsk}
            </Link>
          ) : null}
        </div>

        {showLauncher ? (
          <section className="launcher" aria-label={m.taskPrompt}>
            <h2>{m.taskPrompt}</h2>
            <div className="choices">
              <Link className="choice" href="/applications/new?type=publication">
                <strong>{m.taskPublish}</strong>
                <span className="muted">{m.taskPublishHint}</span>
              </Link>
              <Link className="choice" href={fastRoute ? "/contribution-notes" : "/applications/new?type=contribution"}>
                <strong>{m.taskContribute}</strong>
                <span className="muted">{fastRoute ? m.taskContributeFast : m.taskContributeHint}</span>
              </Link>
              <Link className="choice" href="/events">
                <strong>{m.taskEvent}</strong>
                <span className="muted">{m.taskEventHint}</span>
              </Link>
              <Link className="choice" href="/tickets">
                <strong>{m.taskAsk}</strong>
                <span className="muted">{m.taskAskHint}</span>
              </Link>
            </div>
          </section>
        ) : null}

        {approver ? (
          <section className="stack" style={{ marginTop: 20 }} aria-label={m.reviewPrompt}>
            <h2>
              {m.reviewPrompt}
              {reviews.length > 0 ? <span className="count">{reviews.length}</span> : null}
            </h2>
            {reviews.length === 0 ? <p className="muted">{m.reviewEmpty}</p> : <Queue items={reviews} locale={locale} />}
          </section>
        ) : null}

        {staff ? (
          <div className="grid-2" style={{ marginTop: 20 }}>
            <section className="card">
              <h2>{m.openInquiries}</h2>
              {openTickets.length === 0 ? <p className="muted">{m.inquiriesEmpty}</p> : null}
              {openTickets.map((ticket) => (
                <Link key={ticket.id} className="notice" href={`/tickets/${ticket.id}`}>
                  <strong>{ticket.title}</strong>
                  <span>{ticket.requesterName}</span>
                </Link>
              ))}
            </section>
            <section className="card">
              <h2>{m.insightAlerts}</h2>
              {alerts.length === 0 ? <p className="muted">{m.insightAlertsEmpty}</p> : null}
              {alerts.map((item) => (
                <Link key={item.id} className="notice" href={`/projects/${item.id}`}>
                  <strong>{item.name}</strong>
                  <span>{item.warnings.map((warning) => warningText(warning.message, locale)).join(" / ")}</span>
                </Link>
              ))}
            </section>
          </div>
        ) : null}

        {showLauncher ? (
          <section className="stack" style={{ marginTop: 24 }}>
            <h2>{m.needsAttention}</h2>
            {attention.length === 0 && !trainingDue ? <p className="muted">{m.attentionEmpty}</p> : null}
            {trainingDue ? (
              <Link className="queue-card" href="/training">
                <strong>{m.trainingMissing}</strong>
                <span className="muted">{m.fixNow}</span>
              </Link>
            ) : null}
            {attention.map((item) => (
              <Link key={item.id} className="queue-card" href={`/applications/${item.id}`}>
                <Badge status={item.status}>{statusLabel(item.status, locale)}</Badge>
                <strong>{item.title}</strong>
                <span className="muted">{item.status === "returned" ? m.fixNow : m.statusDraft}</span>
              </Link>
            ))}
            {progress.length > 0 ? (
              <>
                <h2>{m.inProgress}</h2>
                <Queue items={progress} locale={locale} />
              </>
            ) : null}
          </section>
        ) : null}

        <section className="card" style={{ marginTop: 24 }}>
          <h2>{m.notices}</h2>
          {notices.length === 0 ? <p className="muted">{m.noticesEmpty}</p> : null}
          {notices.map((notice) =>
            notice.href ? (
              <Link key={`${notice.createdAt}-${notice.title}`} className="notice" href={notice.href}>
                <strong>{noticeTitle(notice.title, locale)}</strong>
                <span>{notice.body}</span>
                <small className="muted">{formatDateTime(notice.createdAt)}</small>
              </Link>
            ) : (
              <div key={`${notice.createdAt}-${notice.title}`} className="notice">
                <strong>{noticeTitle(notice.title, locale)}</strong>
                <span>{notice.body}</span>
              </div>
            ),
          )}
        </section>
      </>
    );
  });
}

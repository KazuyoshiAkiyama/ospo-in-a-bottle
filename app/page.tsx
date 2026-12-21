import Link from "next/link";
import { Badge } from "@/components/badge";
import { canCreate, listInbox, listInProgress } from "@/src/server/applications";
import { listInsightAlerts } from "@/src/server/insight";
import { getLocale } from "@/src/server/locale";
import { listNotices } from "@/src/server/notices";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { getSettings } from "@/src/server/settings";
import { formatDateTime } from "@/src/shared/format";
import { messages, noticeTitle, roleLabel, statusLabel, typeLabel, warningText } from "@/src/shared/messages";

export default async function HomePage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const settings = await getSettings();
  const m = messages(locale);
  const [inbox, progress, notices, alerts] = await Promise.all([
    listInbox(actor),
    listInProgress(actor),
    listNotices(actor),
    listInsightAlerts(),
  ]);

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
        {canCreate(actor) ? (
          <Link className="btn primary" href="/applications/new">
            {m.newApplication}
          </Link>
        ) : null}
      </div>
      {settings.demoMode && actor.authMode !== "oidc" ? <p className="lede">{m.demoLede}</p> : null}
      <div className="grid-2" style={{ marginTop: 20 }}>
        <section className="stack">
          <h2>{m.inbox}</h2>
          {inbox.length === 0 ? <p className="muted">{m.inboxEmpty}</p> : null}
          {inbox.map((item) => (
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
          {progress.length > 0 ? (
            <>
              <h2>{m.inProgress}</h2>
              {progress.map((item) => (
                <Link key={item.id} className="queue-card" href={`/applications/${item.id}`}>
                  <Badge status={item.status}>{statusLabel(item.status, locale)}</Badge>
                  <strong>{item.title}</strong>
                  <span className="muted">{typeLabel(item.type, locale)}</span>
                </Link>
              ))}
            </>
          ) : null}
        </section>
        <aside className="stack">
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
          <section className="card">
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
        </aside>
      </div>
    </>
  );
  });
}

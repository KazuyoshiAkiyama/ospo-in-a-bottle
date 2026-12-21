import Link from "next/link";
import { Badge } from "@/components/badge";
import { canCreate, listInbox, listInProgress } from "@/src/server/applications";
import { listInsightAlerts } from "@/src/server/insight";
import { listNotices } from "@/src/server/notices";
import { requireActor } from "@/src/server/page-actor";
import { getSettings } from "@/src/server/settings";
import { formatDateTime, fiscalYearLabel } from "@/src/shared/format";
import { ROLE_LABEL } from "@/src/shared/labels";

export default async function HomePage() {
  const actor = await requireActor();
  const settings = await getSettings();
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
          <p className="eyebrow">{actor.roles.map((role) => ROLE_LABEL[role]).join(" · ")}</p>
          <h1>{actor.name}さん</h1>
        </div>
        {canCreate(actor) ? (
          <Link className="btn primary" href="/applications/new">
            新しい申請
          </Link>
        ) : null}
      </div>
      {settings.demoMode && actor.authMode !== "oidc" ? (
        <p className="lede">画面上部のロールを切り替えると、申請から承認までを一人で進められます。</p>
      ) : null}
      <div className="grid-2" style={{ marginTop: 20 }}>
        <section className="stack">
          <h2>対応待ち</h2>
          {inbox.length === 0 ? <p className="muted">対応待ちはありません。</p> : null}
          {inbox.map((item) => (
            <Link key={item.id} className="queue-card" href={`/applications/${item.id}`}>
              <Badge status={item.status}>{item.statusLabel}</Badge>
              <strong>{item.title}</strong>
              <span className="muted">
                {item.typeLabel} · {item.applicantName} · {fiscalYearLabel(item.fiscalYear)}
              </span>
            </Link>
          ))}
          {progress.length > 0 ? (
            <>
              <h2>進行中</h2>
              {progress.map((item) => (
                <Link key={item.id} className="queue-card" href={`/applications/${item.id}`}>
                  <Badge status={item.status}>{item.statusLabel}</Badge>
                  <strong>{item.title}</strong>
                  <span className="muted">{item.typeLabel}</span>
                </Link>
              ))}
            </>
          ) : null}
        </section>
        <aside className="stack">
          <section className="card">
            <h2>プロジェクトの注意</h2>
            {alerts.length === 0 ? <p className="muted">注意のあるプロジェクトはありません。</p> : null}
            {alerts.map((item) => (
              <Link key={item.id} className="notice" href={`/projects/${item.id}`}>
                <strong>{item.name}</strong>
                <span>{item.warnings.map((warning) => warning.message).join(" / ")}</span>
              </Link>
            ))}
          </section>
          <section className="card">
            <h2>お知らせ</h2>
          {notices.length === 0 ? <p className="muted">新しいお知らせはありません。</p> : null}
          {notices.map((notice) =>
            notice.href ? (
              <Link key={`${notice.createdAt}-${notice.title}`} className="notice" href={notice.href}>
                <strong>{notice.title}</strong>
                <span>{notice.body}</span>
                <small className="muted">{formatDateTime(notice.createdAt)}</small>
              </Link>
            ) : (
              <div key={`${notice.createdAt}-${notice.title}`} className="notice">
                <strong>{notice.title}</strong>
                <span>{notice.body}</span>
              </div>
            ),
          )}
          </section>
        </aside>
      </div>
    </>
  );
}

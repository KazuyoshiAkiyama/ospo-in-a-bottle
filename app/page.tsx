// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { Badge } from "@/components/badge";
import { CommunityHomeCard } from "@/components/community-home-card";
import { communityUnreadCount } from "@/src/server/community";
import { Callout } from "@/components/callout";
import { Icon } from "@/components/icons";
import { can } from "@/src/server/authorize";
import { listPublicationRequests } from "@/modules/_articles/articles";
import { canCreate, listInbox, listInProgress, type ApplicationListItem } from "@/src/server/applications";
import { sql } from "@/src/server/db";
import { moduleCards } from "@/src/server/module-cards";
import { loadModules } from "@/src/server/modules";
import { listInsightAlerts } from "@/src/server/insight";
import { getLocale } from "@/src/server/locale";
import { listNotices } from "@/src/server/notices";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { getQualification } from "@/src/server/prereview";
import { trainingFor } from "@/src/server/qualification-profile";
import { listRoleNames } from "@/src/server/roles";
import { getSettings } from "@/src/server/settings";
import { trainingInUse } from "@/src/server/training";
import { listTickets } from "@/src/server/tickets";
import { formatDateTime } from "@/src/shared/format";
import { messages, noticeTitle, statusLabel, typeLabel, warningText } from "@/src/shared/messages";
import { REVIEW_STATUSES, reviewsApplications } from "@/src/shared/navigation";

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
    const modules = loadModules();
    const approver = modules.requests && reviewsApplications(actor.capabilities);
    const seesTickets = can(actor, "ticket.manage");
    const seesAlerts = modules.requests && can(actor, "insight.manage");
    const [roleNames, inbox, progress, notices, alerts, tickets] = await Promise.all([
      listRoleNames({ query: sql }, locale),
      modules.requests ? listInbox(actor) : Promise.resolve([]),
      modules.requests ? listInProgress(actor) : Promise.resolve([]),
      listNotices(actor),
      seesAlerts ? listInsightAlerts() : Promise.resolve([]),
      seesTickets ? listTickets(actor) : Promise.resolve([]),
    ]);
    const [articleRequests, cards] = await Promise.all([listPublicationRequests(actor), moduleCards(actor, locale)]);
    const reviews = inbox.filter((item) => (REVIEW_STATUSES as readonly string[]).includes(item.status));
    const attention = inbox.filter((item) => item.status === "draft" || item.status === "returned");
    const openTickets = tickets.filter((ticket) => ticket.status === "new" || ticket.status === "in_progress");
    const qualification = await getQualification(actor.id);
    const fastRoute = settings.prereview.fastRouteEnabled && qualification?.effectiveStatus === "qualified";
    let trainingDue = false;
    if (modules.requests && !approver && trainingInUse(settings)) {
      const training = (await trainingFor([actor.id])).get(actor.id);
      trainingDue = training?.state !== "satisfied";
    }

    return (
      <>
        <div className="page-head">
          <div>
            <p className="eyebrow">{roleNames.get(actor.id)}</p>
            <h1>
              {actor.name}
              {m.honorific}
            </h1>
          </div>
        </div>

        {approver ? (
          <section className="stack" style={{ marginTop: 20 }} aria-label={m.reviewPrompt}>
            <h2>
              {m.reviewPrompt}
              {reviews.length > 0 ? <span className="count">{reviews.length}</span> : null}
            </h2>
            {reviews.length === 0 ? <p className="muted">{m.reviewEmpty}</p> : <Queue items={reviews} locale={locale} />}
          </section>
        ) : null}

        {canCreate(actor) || !modules.requests ? (
          <section className="launcher" aria-label={m.taskPrompt}>
            <h2>{m.taskPrompt}</h2>
            <div className="choices">
              {modules.requests ? (
                <>
                  <Link className="choice" href="/applications/new?type=publication">
                    <Icon name="publish" />
                    <strong>{m.taskPublish}</strong>
                  </Link>
                  <Link className="choice" href={fastRoute ? "/contribution-notes" : "/applications/new?type=contribution"}>
                    <Icon name="contribute" />
                    <strong>{m.taskContribute}</strong>
                  </Link>
                </>
              ) : null}
              {modules.events ? (
                <Link className="choice" href="/events">
                  <Icon name="speak" />
                  <strong>{m.taskEvent}</strong>
                </Link>
              ) : null}
              <Link className="choice" href="/tickets">
                <Icon name="inbox" />
                <strong>{m.taskAsk}</strong>
              </Link>
              <Link className="choice" href="/guide">
                <Icon name="info" />
                <strong>{m.taskGuide}</strong>
              </Link>
            </div>
          </section>
        ) : null}

        {seesTickets || seesAlerts ? (
          <div className="grid-2" style={{ marginTop: 20 }}>
            {seesTickets ? (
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
            ) : null}
            {seesAlerts ? (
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
            ) : null}
          </div>
        ) : null}

        {modules.requests && (!approver || attention.length > 0 || progress.length > 0) ? (
          <section className="stack" style={{ marginTop: 24 }}>
            <h2>{m.needsAttention}</h2>
            {attention.length === 0 && !trainingDue ? <p className="muted">{m.attentionEmpty}</p> : null}
            {trainingDue ? (
              <Link href="/training">
                <Callout title={`${m.trainingMissing} · ${m.criticalTraining}`}>{m.trainingUnlock}</Callout>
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

        {articleRequests.length > 0 ? (
          <section className="card content-requests" style={{ marginTop: 20 }} aria-label={m.contentRequestsTitle}>
            <h2>
              {m.contentRequestsTitle}
              <span className="count">{articleRequests.length}</span>
            </h2>
            {articleRequests.map((item) => (
              <Link key={item.id} className="notice" href={`/${item.kind}/${encodeURIComponent(item.slug)}`}>
                <strong>{item.title}</strong>
                <span>
                  {item.kind === "blog" ? m.navBlog : m.navLibrary} · {item.authorName}
                </span>
              </Link>
            ))}
          </section>
        ) : null}

        {cards.length > 0 ? (
          <div className="grid-2 content-home" style={{ marginTop: 24 }}>
            {cards.map((card) => (
              <section key={card.id} className="card">
                <div className="heading-row content-home-head">
                  <h2>{card.title}</h2>
                  {card.action ? (
                    <Link href={card.action.href} className="btn content-write-small">
                      {card.action.label}
                    </Link>
                  ) : null}
                  <Link href={card.href} className="content-see-all">
                    {m.contentSeeAll} ›
                  </Link>
                </div>
                {card.items.length === 0 ? <p className="muted">{card.empty}</p> : null}
                {card.items.map((item) => (
                  <Link key={item.href} className="notice" href={item.href}>
                    <strong>{item.title}</strong>
                    <span>{item.text}</span>
                  </Link>
                ))}
              </section>
            ))}
          </div>
        ) : null}
        {modules.community && can(actor, "community.read") ? <CommunityHomeCard locale={locale} unread={await communityUnreadCount(actor)} /> : null}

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

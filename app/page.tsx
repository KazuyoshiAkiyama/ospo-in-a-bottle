// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { PersonName } from "@/components/person-name";
import { HomeView } from "@/components/home-view";
import { CommunityHomeCard } from "@/components/community-home-card";
import { communityUnreadCount } from "@/src/server/community";
import { can } from "@/src/server/authorize";
import { listPublicationRequests } from "@/modules/_articles/articles";
import { canCreate, listApplications, listInbox, listInProgress } from "@/src/server/applications";
import { sql } from "@/src/server/db";
import { moduleCards } from "@/src/server/module-cards";
import { loadModules } from "@/src/server/modules";
import { listInsightAlerts } from "@/src/server/insight";
import { getLocale } from "@/src/server/locale";
import { listNotices } from "@/src/server/notices";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { getQualification, listWaitingQualifications, qualifiedUserIds } from "@/src/server/prereview";
import { trainingFor } from "@/src/server/qualification-profile";
import { listRoleNames } from "@/src/server/roles";
import { getSettings } from "@/src/server/settings";
import { trainingInUse } from "@/src/server/training";
import { listTickets } from "@/src/server/tickets";
import { formatDateTime } from "@/src/shared/format";
import { messages, noticeTitle } from "@/src/shared/messages";
import { reviewsApplications, seesAllQualifications } from "@/src/shared/navigation";

export default async function HomePage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const settings = await getSettings();
    const m = messages(locale);
    const modules = loadModules();
    const [roleNames, reviews, inbox, progress, notices, alerts, openTickets] = await Promise.all([
      listRoleNames({ query: sql }, locale),
      modules.requests && reviewsApplications(actor.capabilities) ? listApplications(actor, { review: true }) : null,
      modules.requests ? listInbox(actor) : Promise.resolve([]),
      modules.requests ? listInProgress(actor) : Promise.resolve([]),
      listNotices(actor),
      modules.requests && can(actor, "insight.manage") ? listInsightAlerts() : null,
      can(actor, "ticket.manage")
        ? listTickets(actor).then((tickets) => tickets.filter((ticket) => ticket.status === "new" || ticket.status === "in_progress"))
        : null,
    ]);
    const reviewsQualifications = modules.requests && (can(actor, "qualification.review.manager") || seesAllQualifications(actor.capabilities));
    const [articleRequests, cards, waiting, qualified] = await Promise.all([
      listPublicationRequests(actor),
      moduleCards(actor, locale),
      reviewsQualifications ? listWaitingQualifications(actor) : null,
      qualifiedUserIds(),
    ]);
    const attention = inbox.filter((item) => item.status === "draft" || item.status === "returned");
    const qualification = await getQualification(actor.id);
    const fastRoute = settings.prereview.fastRouteEnabled && qualification?.effectiveStatus === "qualified";
    let trainingDue = false;
    if (modules.requests && trainingInUse(settings)) {
      const training = (await trainingFor([actor.id])).get(actor.id);
      trainingDue = training?.state !== "satisfied";
    }

    return (
      <HomeView
        locale={locale}
        roles={roleNames.get(actor.id)}
        name={actor.name}
        modules={{ requests: modules.requests, events: modules.events, guide: true }}
        canApply={canCreate(actor)}
        fastRoute={fastRoute}
        attention={attention}
        progress={progress}
        trainingDue={trainingDue}
        reviews={reviews}
        waitingQualifications={waiting?.map((item) => ({ id: item.id, name: item.developerName, status: item.effectiveStatus })) ?? null}
        qualified={qualified}
        tickets={openTickets}
        alerts={alerts}
      >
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
                  {item.kind === "blog" ? m.navBlog : m.navLibrary} · <PersonName name={item.authorName} qualified={qualified.has(item.authorId)} locale={locale} />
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
      </HomeView>
    );
  });
}

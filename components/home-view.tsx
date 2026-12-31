// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/badge";
import { Callout } from "@/components/callout";
import { Icon } from "@/components/icons";
import { PersonName } from "@/components/person-name";
import { TitledSection } from "@/components/titled-section";
import type { Locale } from "@/src/shared/locale";
import { messages, qualificationStatusLabel, statusLabel, typeLabel, warningText } from "@/src/shared/messages";

type Row = { id: string; type: string; title: string; applicantId: string; applicantName: string; fiscalYear: number; status: string };

type HomeViewProps = {
  locale: Locale;
  roles: ReactNode;
  name: string;
  modules: { requests: boolean; events: boolean; guide: boolean };
  canApply: boolean;
  fastRoute: boolean;
  attention: Row[];
  progress: Row[];
  trainingDue: boolean;
  /** null: the person lacks the capability. */
  reviews: Row[] | null;
  waitingQualifications: { id: string; name: string; status: string }[] | null;
  tickets: { id: string; title: string; requesterId: string; requesterName: string }[] | null;
  qualified: ReadonlySet<string>;
  alerts: { id: string; name: string; warnings: { message: string }[] }[] | null;
  applicationHref?: (id: string) => string;
  ticketHref?: (id: string) => string;
  children: ReactNode;
};

export function HomeView({
  locale,
  roles,
  name,
  modules,
  canApply,
  fastRoute,
  attention,
  progress,
  trainingDue,
  reviews,
  waitingQualifications,
  qualified,
  tickets,
  alerts,
  applicationHref = (id) => `/applications/${id}`,
  ticketHref = (id) => `/tickets/${id}`,
  children,
}: HomeViewProps) {
  const m = messages(locale);
  const queue = (items: Row[]) => (
    <div className="stack">
      {items.map((item) => (
        <Link key={item.id} className="queue-card" href={applicationHref(item.id)}>
          <Badge status={item.status}>{statusLabel(item.status, locale)}</Badge>
          <strong>{item.title}</strong>
          <span className="meta">
            <span>{typeLabel(item.type, locale)}</span>
            <PersonName name={item.applicantName} qualified={qualified.has(item.applicantId)} locale={locale} />
            <span>{m.fiscalYear(item.fiscalYear)}</span>
          </span>
        </Link>
      ))}
    </div>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">{roles}</p>
          <h1>
            {name}
            {m.honorific}
          </h1>
        </div>
      </div>

      {reviews ? (
        <section className="stack" style={{ marginTop: 20 }} aria-label={m.reviewPrompt}>
          <h2>
            {m.reviewPrompt}
            {reviews.length > 0 ? <span className="count">{reviews.length}</span> : null}
          </h2>
          {reviews.length === 0 ? <p className="muted">{m.reviewEmpty}</p> : queue(reviews)}
        </section>
      ) : null}

      {waitingQualifications && waitingQualifications.length > 0 ? (
        <TitledSection title={m.waitingQualifications} why={m.waitingQualificationsWhy} count={waitingQualifications.length} empty={m.waitingQualificationsEmpty}>
          {waitingQualifications.map((item) => (
            <Link key={item.id} className="queue-card" href={`/qualifications/${item.id}`}>
              <strong>{item.name}</strong>
              <span className="muted">{qualificationStatusLabel(item.status, locale)}</span>
            </Link>
          ))}
        </TitledSection>
      ) : null}

      <section className="launcher" aria-label={m.taskPrompt}>
        <h2>{m.taskPrompt}</h2>
        <div className="choices">
          {modules.requests && canApply ? (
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
          {modules.guide ? (
            <Link className="choice" href="/guide">
              <Icon name="info" />
              <strong>{m.taskGuide}</strong>
            </Link>
          ) : null}
        </div>
      </section>

      {tickets || alerts ? (
        <div className="grid-2" style={{ marginTop: 20 }}>
          {tickets ? (
            <section className="card">
              <h2>{m.openInquiries}</h2>
              {tickets.length === 0 ? <p className="muted">{m.inquiriesEmpty}</p> : null}
              {tickets.map((ticket) => (
                <Link key={ticket.id} className="notice" href={ticketHref(ticket.id)}>
                  <strong>{ticket.title}</strong>
                  <span>
                    <PersonName name={ticket.requesterName} qualified={qualified.has(ticket.requesterId)} locale={locale} />
                  </span>
                </Link>
              ))}
            </section>
          ) : null}
          {alerts ? (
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

      {modules.requests ? (
        <section className="stack" style={{ marginTop: 24 }}>
          <h2>{m.needsAttention}</h2>
          {attention.length === 0 && !trainingDue ? <p className="muted">{m.attentionEmpty}</p> : null}
          {trainingDue ? (
            <Link href="/training">
              <Callout title={`${m.trainingMissing} · ${m.criticalTraining}`}>{m.trainingUnlock}</Callout>
            </Link>
          ) : null}
          {attention.map((item) => (
            <Link key={item.id} className="queue-card" href={applicationHref(item.id)}>
              <Badge status={item.status}>{statusLabel(item.status, locale)}</Badge>
              <strong>{item.title}</strong>
              <span className="muted">{item.status === "returned" ? m.fixNow : m.statusDraft}</span>
            </Link>
          ))}
          {progress.length > 0 ? (
            <>
              <h2>{m.inProgress}</h2>
              {queue(progress)}
            </>
          ) : null}
        </section>
      ) : null}

      {children}
    </>
  );
}

"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { NewApplicationForm } from "@/components/new-application-form";
import { NoticeConditions } from "@/components/route-check";
import attendanceForm from "@/config/forms/event_attendance.json";
import contributionForm from "@/config/forms/contribution.json";
import publicationForm from "@/config/forms/publication.json";
import registrationForm from "@/config/forms/project_registration.json";
import blanketForm from "@/config/forms/blanket_contribution.json";
import membershipForm from "@/config/forms/community_membership.json";
import sponsorshipForm from "@/config/forms/sponsorship.json";
import talkForm from "@/config/forms/event_talk.json";
import type { FormSnapshot } from "@/src/server/types";
import { localizeFormUi } from "@/src/shared/form-ui";
import { noticeText } from "@/src/shared/notice";
import { formatMoney } from "@/src/shared/currencies";
import { copiedValues, urlsOf } from "@/src/shared/form-values";
import { originalText, requestMessages } from "@/src/shared/request-messages";
import type { TrainingFile } from "@/src/shared/training";
import { AddedFilesCard } from "@/components/added-files";
import { FieldValueView } from "@/components/field-value";
import { demoExport } from "./export";
import { demoPreview, demoProjectChoices, isProvisional, permitProblem, projectAt, today } from "./notice";
import { Badge } from "@/components/badge";
import { ExternalLink } from "@/components/external-link";
import { decisionLabels } from "@/components/decision-bar";
import type { DecisionAction } from "@/src/shared/workflow-actions";
import { PersonName } from "@/components/person-name";
import { HomeView } from "@/components/home-view";
import { QueueSwitch } from "@/components/queue-switch";
import { InfoTip } from "@/components/info-tip";
import { formatDateTime } from "@/src/shared/format";
import { STATUS_LABEL, TYPE_LABEL } from "@/src/shared/labels";
import {
  actionLabel,
  messages,
  noteStatusLabel,
  projectStatusLabel,
  roleLabel,
  routeText,
  statusLabel,
  tierLabel,
  translateError,
  typeLabel,
} from "@/src/shared/messages";
import { reviewsApplications } from "@/src/shared/navigation";
import type { DemoApplication } from "./seed";
import { appHref, canDecide, decisionsFor, demoQualified, inboxForActor, ticketHref, useDemo, visibleTo } from "./store";
import { demoTrained } from "./training";
import { DemoContentHome } from "./views-content";
import { DemoCommunityHomeCard } from "./community-view";

export function DemoHome() {
  const { state, actor, locale } = useDemo();
  const m = messages(locale);
  const visible = visibleTo(actor, state);
  const inbox = inboxForActor(state, actor);
  const reviews = reviewsApplications(actor.capabilities) ? visible.applications.filter((item) => canDecide(actor, item)) : null;
  const attention = inbox.filter((item) => item.status === "draft" || item.status === "returned");
  const progress = state.applications.filter(
    (item) =>
      item.applicantId === actor.id &&
      ["manager_review", "ospo_review", "legal_review"].includes(item.status),
  );
  const openTickets = actor.capabilities.has("ticket.manage")
    ? state.tickets.filter((t) => t.status === "new" || t.status === "in_progress")
    : null;
  const alerts = actor.capabilities.has("insight.manage") ? state.projects.filter((p) => p.warnings.length > 0) : null;

  return (
    <HomeView
      locale={locale}
      roles={actor.roles.map((r) => roleLabel(r, locale)).join(" ")}
      name={actor.name}
      modules={{ requests: true, events: true, guide: false }}
      canApply={actor.capabilities.has("application.create")}
      attention={attention}
      progress={progress}
      trainingDue={!demoTrained(state, actor.id)}
      reviews={reviews}
      waitingQualifications={
        actor.capabilities.has("qualification.review.ospo")
          ? state.qualifications.filter((item) => item.effectiveStatus === "pending").map((item) => ({ id: item.id, name: item.developerName, status: item.effectiveStatus }))
          : null
      }
      qualified={demoQualified(state)}
      tickets={openTickets}
      alerts={alerts}
      applicationHref={appHref}
      ticketHref={ticketHref}
    >
      <DemoContentHome />
      <DemoCommunityHomeCard />

      <section className="card" style={{ marginTop: 24 }}>
        <h2>{m.notices}</h2>
        {visible.applications.slice(0, 3).map((item) => (
          <Link key={item.id} className="notice" href={appHref(item.id)}>
            <strong>{statusLabel(item.status, locale)}</strong>
            <span>{item.title}</span>
            <small className="muted">{formatDateTime(item.updatedAt)}</small>
          </Link>
        ))}
      </section>
    </HomeView>
  );
}

export function ApplicationsView() {
  const { state, actor, locale } = useDemo();
  const m = messages(locale);
  const search = useSearchParams();
  const reviewer = reviewsApplications(actor.capabilities);
  const qualified = demoQualified(state);
  const queue = reviewer && search.get("queue") === "review";
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [keyword, setKeyword] = useState("");

  const items = useMemo(() => {
    const base = visibleTo(actor, state).applications.filter((item) => !queue || canDecide(actor, item));
    const needle = keyword.trim().toLowerCase();
    return base.filter((item) => {
      if (status && item.status !== status) return false;
      if (type && item.type !== type) return false;
      if (needle && !(item.title + " " + item.applicantName).toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [state, actor, queue, status, type, keyword]);

  return (
    <>
      <div className="page-head">
        <h1>{m.navRequests}</h1>
        {actor.capabilities.has("application.create") ? (
          <Link className="btn primary" href="/applications/new">
            {m.newApplication}
          </Link>
        ) : null}
      </div>

      {reviewer ? <QueueSwitch queue={queue} locale={locale} /> : null}
      {items.length > 0 ? <button type="button" className="btn" onClick={() => void demoExport(items, null, locale)}>{m.exportExcel}</button> : null}
      <div className="filters card" style={{ margin: "16px 0" }}>
        <div className="field">
          <label htmlFor="demo-status">{m.status}</label>
          <select id="demo-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{m.all}</option>
            {Object.keys(STATUS_LABEL).map((value) => (
              <option key={value} value={value}>
                {statusLabel(value, locale)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="demo-type">{m.type}</label>
          <select id="demo-type" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">{m.all}</option>
            {Object.keys(TYPE_LABEL).map((value) => (
              <option key={value} value={value}>
                {typeLabel(value, locale)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="demo-keyword">{m.keyword}</label>
          <input
            id="demo-keyword"
            value={keyword}
            placeholder={m.keywordPlaceholder}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </div>
      </div>

      <section className="card">
        {items.length === 0 ? <p className="muted">{m.noMatches}</p> : null}
        {items.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{m.title}</th>
                  <th>{m.type}</th>
                  <th>{m.status}</th>
                  <th>{m.applicant}</th>
                  <th>{m.updated}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td data-label={m.title}>
                      <Link href={appHref(item.id)}>{item.title}</Link>
                    </td>
                    <td data-label={m.type}>{typeLabel(item.type, locale)}</td>
                    <td data-label={m.status}>
                      <Badge status={item.status}>{statusLabel(item.status, locale)}</Badge>
                    </td>
                    <td data-label={m.applicant}>
                      <PersonName name={item.applicantName} qualified={qualified.has(item.applicantId)} locale={locale} />
                    </td>
                    <td data-label={m.updated}>{formatDateTime(item.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
      {visibleTo(actor, state).notes.length > 0 ? <p><Link href="/contribution-notes">{noticeText(locale).earlier}</Link></p> : null}
    </>
  );
}

/** The demo has no server, so it records only the name of a file. */
const demoUpload = async (file: File): Promise<{ file: TrainingFile }> => ({ file: { id: crypto.randomUUID(), name: file.name, mediaType: file.type, size: file.size, missing: false } });

const FORMS = { contribution: contributionForm, publication: publicationForm, project_registration: registrationForm, blanket_contribution: blanketForm, community_membership: membershipForm, event_attendance: attendanceForm, event_talk: talkForm, sponsorship: sponsorshipForm };

function demoForm(type: DemoApplication["type"], locale: Parameters<typeof localizeFormUi>[1]) {
  const ui = localizeFormUi(FORMS[type].ui as FormSnapshot["ui"], locale);
  // The pages of the demo have a base path.
  for (const field of Object.values(ui.fields)) if (field.template) field.template = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${field.template}`;
  return ui;
}

export function NewApplicationView() {
  const { state, actor, locale, createApplication } = useDemo();
  const search = useSearchParams();
  const router = useRouter();
  const m = messages(locale);
  const types = Object.keys(FORMS) as DemoApplication["type"][];
  const events = state.events.filter((event) => event.status === "published").map(({ id, title, url, startsOn, fiscalYear }) => ({ id, title, url, startsOn, fiscalYear }));
  const loadPreview = useCallback(
    async (request: string) => {
      const { type, data } = JSON.parse(request) as { type: DemoApplication["type"]; data: Record<string, unknown> };
      return demoPreview(state, actor, type, data);
    },
    [state, actor],
  );
  return (
    <>
      <h1>{m.newApplication}</h1>
      <div style={{ marginTop: 16 }}>
        <NewApplicationForm
          key={`${locale}-${search.get("type")}`}
          kinds={types.map((type) => ({ type, label: typeLabel(type, locale), ui: demoForm(type, locale), managerRequired: false }))}
          tools={{ projects: demoProjectChoices(state, actor.id), upload: demoUpload, openRegistration: () => router.push("/applications/new?type=project_registration") }}
          initialType={types.find((type) => type === search.get("type")) ?? "contribution"}
          events={events}
          initialEventId={events.find((event) => event.id === search.get("eventId"))?.id ?? ""}
          years={[2026]}
          defaultYear={2026}
          managers={[]}
          loadPreview={loadPreview}
          sendRequest={async ({ type, data, ...input }) => {
            const { blocked } = demoPreview(state, actor, type, data);
            if (blocked && input.submit) return { error: blocked.message };
            const missing = input.submit ? FORMS[type].schema.required.filter((key) => data[key] === undefined) : [];
            if (missing.length > 0) return { error: "入力内容を確認してください", fields: Object.fromEntries(missing.map((key) => [key, m.required])) };
            return { id: createApplication({ type, title: String(data.title ?? data.eventName ?? m.newApplication), data: data as DemoApplication["data"], ...input }) };
          }}
          hrefFor={appHref}
        />
      </div>
    </>
  );
}

export function ApplicationDetailView({ id }: { id?: string }) {
  const { state, actor, locale, transitionApplication, createApplication, changeApplication } = useDemo();
  const router = useRouter();
  const m = messages(locale);
  const search = useSearchParams();
  const resolvedId = id ?? search.get("id") ?? "";
  const detail = visibleTo(actor, state).applications.find((item) => item.id === resolvedId);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");

  if (!detail) {
    return (
      <>
        <p className="eyebrow">
          <Link href="/applications">{m.applications}</Link>
        </p>
        <h1>{m.notFound}</h1>
      </>
    );
  }

  const canSubmit = (detail.status === "draft" || detail.status === "returned") && (detail.applicantId === actor.id || actor.capabilities.has("application.transition.on_behalf"));
  const t = requestMessages(locale);
  const ui = demoForm(detail.type, locale);
  const fields = ui.fields;
  const canAddFiles = detail.applicantId === actor.id && detail.status !== "draft" && detail.status !== "rejected";
  const later = ui.order.flatMap((key) => {
    const files = (detail.addedFiles ?? []).filter((item) => item.field === key).map(({ file, addedAt, addedBy }) => ({ ...file, addedAt, addedBy }));
    return fields[key]?.later && (canAddFiles || files.length > 0) ? [{ key, label: fields[key].label, help: fields[key].help, template: fields[key].template, files }] : [];
  });
  const grantEnded = Boolean(detail.policy.grant && detail.policy.grant.expiresOn < today());
  const project = urlsOf(detail.data, "repositoryUrl").map((url) => projectAt(state, url)).find(Boolean);
  const payments = state.amounts.filter((item) => item.applicationId === detail.id);
  const decisions = decisionsFor(state, actor, detail);
  const reporting = decisions.includes("report");
  const labels = decisionLabels(m);

  function decide(action: DecisionAction) {
    if (action !== "approve" && action !== "to_legal" && !comment.trim()) {
      setError(m.commentNeeded);
      return;
    }
    const problem = action === "approve" ? permitProblem(state, detail!.type, detail!.applicantId, detail!.data) : null;
    if (problem) {
      setError(translateError(problem.message, locale));
      return;
    }
    setError("");
    transitionApplication(detail!.id, action, comment);
    setComment("");
  }

  return (
    <>
      <p className="eyebrow">
        <Link href="/applications">{m.applications}</Link>
      </p>
      <div className="page-head">
        <h1>{detail.title}</h1>
        <Badge status={detail.status}>{statusLabel(detail.status, locale)}</Badge>
      </div>
      <p className="meta">
        <span>{typeLabel(detail.type, locale)}</span>
        <span>{m.fiscalYear(detail.fiscalYear)}</span>
        <span>{detail.applicantName}</span>
        <span>
          {m.roleManager} {detail.managerName}
        </span>
      </p>
      <div className="heading-row">
        <span className="muted">{m.routeLabel}</span>
        <InfoTip text={routeText(detail.policy, locale)} />
      </div>

      {detail.type === "project_registration" || detail.type === "blanket_contribution" ? (
        <p className="wrap-anywhere">
          {noticeText(locale).target}: {project ? <><Link href={"/projects/" + project.id}>{project.name}</Link> · {project.repoUrl} · {tierLabel(project.tier, locale)} · {projectStatusLabel(project.effectiveStatus, locale)}</> : noticeText(locale).notRegistered}
        </p>
      ) : null}
      {isProvisional(state, detail) ? <p className="banner">{t.lastApprovalWaits} <Link href="/projects">{m.navProjects}</Link></p> : null}
      {detail.status === "completed" && detail.policy.grant ? (
        <p className={grantEnded ? "banner" : "muted"}>{grantEnded ? noticeText(locale).grantEnded(detail.policy.grant.expiresOn) : noticeText(locale).grantUntil(detail.policy.grant.expiresOn)}</p>
      ) : null}
      {detail.status === "completed" && detail.applicantId === actor.id ? (
        <p>
          <button type="button" className="btn" onClick={() => router.push(appHref(createApplication({ type: detail.type, title: detail.title, fiscalYear: detail.fiscalYear, submit: false, data: detail.data })))}>
            {m.renew}
          </button>
        </p>
      ) : null}
      <div className="form-actions">
        <button type="button" className="btn" onClick={() => void demoExport([detail], ui, locale)}>{m.exportExcel}</button>
        {actor.capabilities.has("application.create") ? (
          <button type="button" className="btn" onClick={() => router.push(appHref(createApplication({ type: detail.type, title: detail.title, fiscalYear: 2026, submit: false, data: copiedValues(detail.data) as DemoApplication["data"], eventId: detail.eventId })))}>
            {t.copy}
          </button>
        ) : null}
      </div>
      {detail.status === "completed" && detail.type === "community_membership" && actor.capabilities.has("amounts.read") ? (
        <section className="card" style={{ marginTop: 16 }}>
          <h2>{m.paymentsTitle}</h2>
          {payments.length === 0 ? <p className="muted">{m.noPayment}</p> : null}
          {payments.map((item) => (
            <p key={item.id}>
              {item.occurredOn} · {formatMoney(item.amountJpy, "JPY")}{item.original ? ` (${originalText(item.original, "JPY", locale)})` : ""} · {m.referenceNo} {item.referenceNo}
            </p>
          ))}
          {actor.capabilities.has("amounts.manage") ? <Link className="btn" href={"/amounts/new?application=" + detail.id}>{m.recordPayment}</Link> : null}
        </section>
      ) : null}

      {detail.conditions ? (
        <section className="card" style={{ marginTop: 16 }}>
          <h2>{noticeText(locale).filed}</h2>
          <p className="muted">{noticeText(locale).filedBody}</p>
          <NoticeConditions conditions={detail.conditions} locale={locale} />
        </section>
      ) : null}

      <section className="card" style={{ marginTop: 16 }}>
        <h2>{m.contents}</h2>
        <dl className="facts">
          {[...ui.order.filter((key) => key in detail.data), ...Object.keys(detail.data).filter((key) => !ui.order.includes(key) && key !== "projectRef")].map((key) => {
            const value = detail.data[key];
            const shown = typeof value === "boolean" ? (value ? m.yesNo : m.noNo) : (fields[key]?.options?.find((item) => item.value === value)?.label ?? String(value));
            return (
              <div key={key} style={{ display: "contents" }}>
                <dt>{fields[key]?.label ?? (key === "repositoryUrl" ? "URL" : key)}</dt>
                <dd><FieldValueView field={key === "repositoryUrl" ? { widget: "urls" } : fields[key]} data={detail.data} name={key} shown={shown} locale={locale} /></dd>
              </div>
            );
          })}
        </dl>
      </section>

      {later.length > 0 ? (
        <AddedFilesCard
          id={detail.id}
          fields={later}
          canAdd={canAddFiles}
          upload={demoUpload}
          fileHref={null}
          change={async ({ field, file, remove }) => {
            const now = new Date().toISOString();
            changeApplication(detail.id, (app) => ({
              ...app,
              addedFiles: remove ? app.addedFiles?.filter((item) => item.file.id !== file.id) : [...(app.addedFiles ?? []), { field, file: { id: file.id, name: file.name, size: file.size }, addedAt: now, addedBy: actor.name }],
              history: [...app.history, { at: now, actorName: actor.name, action: remove ? "file_remove" : "file_add", comment: file.name }],
            }));
            return null;
          }}
        />
      ) : null}

      {canSubmit ? (
        <section className="card" style={{ marginTop: 16 }}>
          <div className="form-actions">
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                const problem = permitProblem(state, detail.type, detail.applicantId, detail.data);
                setError(problem ? translateError(problem.message, locale) : "");
                if (!problem) transitionApplication(detail.id, "submit");
              }}
            >
              {detail.status === "returned" ? m.fixNow : m.submit}
            </button>
          </div>
          {error ? <p className="error" role="alert">{error}</p> : null}
        </section>
      ) : null}

      {decisions.length > 0 ? (
        <section className="card stack" style={{ marginTop: 16 }}>
          <h2>{reporting ? m.actionReport : m.decision}</h2>
          <div className="field">
            <label htmlFor="demo-comment">{reporting ? m.reportContents : m.commentRequired}</label>
            <textarea id="demo-comment" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} />
          </div>
          {error ? <p className="error">{error}</p> : null}
          <div className="form-actions">
            {decisions.map((action) => (
              <button
                key={action}
                type="button"
                className={action === "approve" || action === "report" ? "btn primary" : action === "reject" ? "btn danger" : "btn"}
                onClick={() => decide(action)}
              >
                {labels[action]}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="card" style={{ marginTop: 16 }}>
        <h2>{m.history}</h2>
        <ul className="history">
          {detail.history.map((entry, index) => (
            <li key={entry.at + "-" + index}>
              <time dateTime={entry.at}>{formatDateTime(entry.at)}</time>
              <strong>{entry.actorName}</strong>
              <span>{actionLabel(entry.action, locale)}</span>
              {entry.comment ? <p className="muted">{entry.comment}</p> : null}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

export function ContributionNotesView() {
  const { state, actor, locale, updateNote } = useDemo();
  const m = messages(locale);
  const t = noticeText(locale);
  return (
    <>
      <p className="eyebrow">
        <Link href="/applications">{m.applications}</Link>
      </p>
      <h1>{t.earlierTitle}</h1>
      <p className="muted">{t.earlierBody}</p>
      <section className="card" style={{ marginTop: 16 }}>
        <h2>{m.list}</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{m.projects}</th>
                <th>{m.title}</th>
                <th>{m.status}</th>
                <th>{m.applicant}</th>
              </tr>
            </thead>
            <tbody>
              {visibleTo(actor, state).notes.map((note) => (
                <tr key={note.id}>
                  <td data-label={m.projects}>{note.projectName}</td>
                  <td data-label={m.title}>
                    <ExternalLink href={note.url}>{note.title}</ExternalLink>
                  </td>
                  <td data-label={m.status}>
                    {noteStatusLabel(note.status, locale)}
                    {actor.capabilities.has("note.manage") && note.status !== "converted" ? (
                      <div className="row">
                        {note.status === "notified" ? (
                          <button type="button" className="btn" onClick={() => updateNote(note.id, "recorded")}>
                            {m.markRecorded}
                          </button>
                        ) : null}
                        <button type="button" className="btn" onClick={() => updateNote(note.id, "converted")}>
                          {m.convertNote}
                        </button>
                      </div>
                    ) : null}
                  </td>
                  <td data-label={m.applicant}>{note.authorName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

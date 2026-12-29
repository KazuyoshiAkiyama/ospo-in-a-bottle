"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { Badge } from "@/components/badge";
import { Callout } from "@/components/callout";
import { ExternalLink } from "@/components/external-link";
import { decisionLabels } from "@/components/decision-bar";
import type { DecisionAction } from "@/src/shared/workflow-actions";
import { Icon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { formatDateTime } from "@/src/shared/format";
import { STATUS_LABEL, TYPE_LABEL } from "@/src/shared/labels";
import {
  actionLabel,
  messages,
  noteStatusLabel,
  roleLabel,
  routeText,
  statusLabel,
  typeLabel,
  warningText,
} from "@/src/shared/messages";
import { REVIEW_STATUSES, reviewsApplications } from "@/src/shared/navigation";
import type { DemoApplication } from "./seed";
import { appHref, decisionsFor, inboxForActor, ticketHref, useDemo } from "./store";
import { DemoContentHome } from "./views-content";
import { DemoCommunityHomeCard } from "./community-view";

function Queue({ items }: { items: DemoApplication[] }) {
  const { locale } = useDemo();
  const m = messages(locale);
  return (
    <div className="stack">
      {items.map((item) => (
        <Link key={item.id} className="queue-card" href={appHref(item.id)}>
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

export function HomeView() {
  const { state, actor, locale } = useDemo();
  const m = messages(locale);
  const approver = reviewsApplications(actor.capabilities);
  const staff = actor.capabilities.has("ticket.manage");
  const inbox = inboxForActor(state, actor);
  const reviews = inbox.filter((item) => (REVIEW_STATUSES as readonly string[]).includes(item.status));
  const attention = inbox.filter((item) => item.status === "draft" || item.status === "returned");
  const progress = state.applications.filter(
    (item) =>
      item.applicantId === actor.id &&
      ["manager_review", "ospo_review", "legal_review"].includes(item.status),
  );
  const openTickets = staff
    ? state.tickets.filter((t) => t.status === "new" || t.status === "in_progress")
    : [];
  const alerts = staff ? state.projects.filter((p) => p.warnings.length > 0) : [];
  const qualification = state.qualifications.find((q) => q.userId === actor.id);
  const fastRoute = state.settings.fastRouteEnabled && qualification?.effectiveStatus === "qualified";
  const training = state.trainings.find((t) => t.userId === actor.id);
  const trainingDue = !approver && training?.state !== "satisfied";

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">{actor.roles.map((r) => roleLabel(r, locale)).join(" ")}</p>
          <h1>
            {actor.name}
            {m.honorific}
          </h1>
        </div>
        {approver && actor.capabilities.has("application.create") ? (
          <Link className="btn primary" href="/applications/new">
            {m.navAsk}
          </Link>
        ) : null}
      </div>

      {!approver ? (
        <section className="launcher" aria-label={m.taskPrompt}>
          <h2>{m.taskPrompt}</h2>
          <div className="choices">
            <Link className="choice" href="/applications/new?type=publication">
              <Icon name="publish" />
              <strong>{m.taskPublish}</strong>
            </Link>
            <Link className="choice" href={fastRoute ? "/contribution-notes" : "/applications/new?type=contribution"}>
              <Icon name="contribute" />
              <strong>{m.taskContribute}</strong>
            </Link>
            <Link className="choice" href="/events">
              <Icon name="speak" />
              <strong>{m.taskEvent}</strong>
            </Link>
            <Link className="choice" href="/tickets">
              <Icon name="inbox" />
              <strong>{m.taskAsk}</strong>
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
          {reviews.length === 0 ? <p className="muted">{m.reviewEmpty}</p> : <Queue items={reviews} />}
        </section>
      ) : null}

      {staff ? (
        <div className="grid-2" style={{ marginTop: 20 }}>
          <section className="card">
            <h2>{m.openInquiries}</h2>
            {openTickets.length === 0 ? <p className="muted">{m.inquiriesEmpty}</p> : null}
            {openTickets.map((ticket) => (
              <Link key={ticket.id} className="notice" href={ticketHref(ticket.id)}>
                <strong>{ticket.title}</strong>
                <span>{ticket.requesterName}</span>
              </Link>
            ))}
          </section>
          <section className="card">
            <h2>{m.insightAlerts}</h2>
            {alerts.length === 0 ? <p className="muted">{m.insightAlertsEmpty}</p> : null}
            {alerts.map((item) => (
              <Link key={item.id} className="notice" href={"/projects/" + item.id}>
                <strong>{item.name}</strong>
                <span>{item.warnings.map((w) => warningText(w.message, locale)).join(" / ")}</span>
              </Link>
            ))}
          </section>
        </div>
      ) : null}

      {!approver || attention.length > 0 || progress.length > 0 ? (
        <section className="stack" style={{ marginTop: 24 }}>
          <h2>{m.needsAttention}</h2>
          {attention.length === 0 && !trainingDue ? <p className="muted">{m.attentionEmpty}</p> : null}
          {trainingDue ? (
            <Link href="/training">
              <Callout title={m.trainingMissing + " · " + m.criticalTraining}>{m.trainingUnlock}</Callout>
            </Link>
          ) : null}
          {attention.map((item) => (
            <Link key={item.id} className="queue-card" href={appHref(item.id)}>
              <Badge status={item.status}>{statusLabel(item.status, locale)}</Badge>
              <strong>{item.title}</strong>
              <span className="muted">{item.status === "returned" ? m.fixNow : m.statusDraft}</span>
            </Link>
          ))}
          {progress.length > 0 ? (
            <>
              <h2>{m.inProgress}</h2>
              <Queue items={progress} />
            </>
          ) : null}
        </section>
      ) : null}

      <DemoCommunityHomeCard />

      <section className="card" style={{ marginTop: 24 }}>
        <h2>{m.notices}</h2>
        {state.applications.slice(0, 3).map((item) => (
          <Link key={item.id} className="notice" href={appHref(item.id)}>
            <strong>{statusLabel(item.status, locale)}</strong>
            <span>{item.title}</span>
            <small className="muted">{formatDateTime(item.updatedAt)}</small>
          </Link>
        ))}
      </section>
    </>
  );
}

export function ApplicationsView() {
  const { state, actor, locale } = useDemo();
  const m = messages(locale);
  const search = useSearchParams();
  const queue = search.get("queue") === "review";
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [keyword, setKeyword] = useState("");

  const items = useMemo(() => {
    const base = queue ? inboxForActor(state, actor) : state.applications;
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
        <h1>{queue ? m.navToReview : m.navRequests}</h1>
        {actor.capabilities.has("application.create") ? (
          <Link className="btn primary" href="/applications/new">
            {m.newApplication}
          </Link>
        ) : null}
      </div>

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
                    <td data-label={m.applicant}>{item.applicantName}</td>
                    <td data-label={m.updated}>{formatDateTime(item.updatedAt)}</td>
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

export function NewApplicationView() {
  const { locale, createApplication } = useDemo();
  const m = messages(locale);
  const router = useRouter();
  const search = useSearchParams();
  const selectedType = search.get("type") as DemoApplication["type"] | null;
  const [title, setTitle] = useState("");
  const [projectName, setProjectName] = useState("");
  const [repoUrl, setRepoUrl] = useState("https://github.com/example/");
  const [license, setLicense] = useState("Apache-2.0");
  const [description, setDescription] = useState("");
  const [purpose, setPurpose] = useState("");

  if (!selectedType) {
    return (
      <>
        <h1>{m.newApplication}</h1>
        <div className="choices" style={{ marginTop: 16 }}>
          <Link className="choice" href="/applications/new?type=contribution">
            <Icon name="contribute" />
            <strong>{m.typeContribution}</strong>
          </Link>
          <Link className="choice" href="/applications/new?type=publication">
            <Icon name="publish" />
            <strong>{m.typePublication}</strong>
          </Link>
          <Link className="choice" href="/applications/new?type=event_attendance">
            <Icon name="speak" />
            <strong>{m.typeAttendance}</strong>
          </Link>
          <Link className="choice" href="/applications/new?type=event_talk">
            <Icon name="speak" />
            <strong>{m.typeTalk}</strong>
          </Link>
        </div>
      </>
    );
  }

  function handleSubmit(submit: boolean) {
    if (!selectedType || !title.trim()) return;
    const id = createApplication({
      type: selectedType,
      title: title.trim(),
      fiscalYear: 2026,
      submit,
      data: {
        projectName: projectName.trim() || "demo-project",
        repositoryUrl: repoUrl.trim(),
        ...(selectedType === "publication" ? { license } : {}),
        description: description.trim(),
        purpose: purpose.trim(),
      },
    });
    router.push(appHref(id));
  }

  return (
    <>
      <p className="eyebrow">
        <Link href="/applications/new">{m.chooseType}</Link>
      </p>
      <h1>{typeLabel(selectedType, locale)}</h1>
      <form
        className="card stack"
        style={{ marginTop: 16, maxWidth: 680 }}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          handleSubmit(true);
        }}
      >
        <div className="field">
          <label htmlFor="new-title">{m.title}</label>
          <input id="new-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="new-project">{m.name}</label>
          <input id="new-project" value={projectName} onChange={(e) => setProjectName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="new-url">URL</label>
          <input id="new-url" value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} />
        </div>
        {selectedType === "publication" ? (
          <div className="field">
            <label htmlFor="new-license">{m.license}</label>
            <input id="new-license" value={license} onChange={(e) => setLicense(e.target.value)} />
          </div>
        ) : null}
        <div className="field">
          <label htmlFor="new-desc">{m.contents}</label>
          <textarea id="new-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="new-purpose">{locale === "ja" ? "目的" : "Purpose"}</label>
          <textarea id="new-purpose" rows={2} value={purpose} onChange={(e) => setPurpose(e.target.value)} />
        </div>
        <div className="form-actions">
          <button type="button" className="btn" onClick={() => handleSubmit(false)}>
            {m.saveDraft}
          </button>
          <button type="submit" className="btn primary">
            {m.submit}
          </button>
        </div>
      </form>
    </>
  );
}

export function ApplicationDetailView({ id }: { id?: string }) {
  const { state, actor, locale, transitionApplication } = useDemo();
  const m = messages(locale);
  const search = useSearchParams();
  const resolvedId = id ?? search.get("id") ?? "";
  const detail = state.applications.find((item) => item.id === resolvedId);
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
  const decisions = decisionsFor(actor, detail);
  const reporting = decisions.includes("report");
  const labels = decisionLabels(m);

  function decide(action: DecisionAction) {
    if (action !== "approve" && action !== "to_legal" && !comment.trim()) {
      setError(m.commentNeeded);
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

      <section className="card" style={{ marginTop: 16 }}>
        <h2>{m.contents}</h2>
        <dl className="facts">
          {Object.entries(detail.data).map(([key, value]) => (
            <div key={key} style={{ display: "contents" }}>
              <dt>{key}</dt>
              <dd>{typeof value === "boolean" ? (value ? m.on : m.off) : String(value)}</dd>
            </div>
          ))}
        </dl>
      </section>

      {canSubmit ? (
        <section className="card" style={{ marginTop: 16 }}>
          <div className="form-actions">
            <button
              type="button"
              className="btn primary"
              onClick={() => transitionApplication(detail.id, "submit")}
            >
              {detail.status === "returned" ? m.fixNow : m.submit}
            </button>
          </div>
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
  const { state, actor, locale, createNote } = useDemo();
  const m = messages(locale);
  const [projectName, setProjectName] = useState(state.projects[0]?.name ?? "example-cli");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("https://github.com/example/example-cli/pull/");

  const qualification = state.qualifications.find((q) => q.userId === actor.id);
  const qualified = qualification?.effectiveStatus === "qualified";
  const training = state.trainings.find((t) => t.userId === actor.id);
  const trained = training?.state === "satisfied";

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    createNote({ projectName, title: title.trim(), url: url.trim() });
    setTitle("");
  }

  return (
    <>
      <div className="heading-row">
        <h1>{m.notesTitle}</h1>
        <InfoTip text={m.tipNotice} />
      </div>
      <section className="card" style={{ marginTop: 16 }}>
        <div className="heading-row">
          <h2>{m.eligibility}</h2>
          <InfoTip text={m.tipFastRoute} />
        </div>
        <p className="account-row">
          <Icon name={trained ? "check" : "warning"} />
          {m.trainingStatus}: {trained ? m.trainingSatisfied : m.trainingMissing}
        </p>
        <p className="account-row">
          <Icon name={qualified ? "badge" : "warning"} />
          {m.qualifications}: {qualified ? "Qualified" : "Pending"}
        </p>
      </section>

      {state.settings.fastRouteEnabled ? (
        <form className="card stack" style={{ marginTop: 16, maxWidth: 640 }} onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="note-project">{m.projects}</label>
            <select id="note-project" value={projectName} onChange={(e) => setProjectName(e.target.value)}>
              {state.projects
                .filter((p) => p.tier !== "prohibited")
                .map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="note-title">{m.title}</label>
            <input id="note-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="note-url">PR / Issue URL</label>
            <input id="note-url" value={url} onChange={(e) => setUrl(e.target.value)} />
          </div>
          <div className="form-actions">
            <button type="submit" className="btn primary">
              {m.submit}
            </button>
          </div>
        </form>
      ) : null}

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
              {state.notes.map((note) => (
                <tr key={note.id}>
                  <td data-label={m.projects}>{note.projectName}</td>
                  <td data-label={m.title}>
                    <ExternalLink href={note.url}>{note.title}</ExternalLink>
                  </td>
                  <td data-label={m.status}>{noteStatusLabel(note.status, locale)}</td>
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

"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Callout } from "@/components/callout";
import { ExternalLink } from "@/components/external-link";
import { Icon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { PersonName } from "@/components/person-name";
import { TitledSection } from "@/components/titled-section";
import { seesAllQualifications } from "@/src/shared/navigation";
import { OwnTraining } from "@/components/own-training";
import { PermissionList } from "@/components/permission-list";
import { RoleTable } from "@/components/role-board";
import { LicensesBoard, type NoticePackage } from "@/components/licenses-board";
import notices from "@/src/generated/third-party-notices.json";
import { DemoMcpSection } from "./mcp-demo";
import { formatDateTime, formatYen } from "@/src/shared/format";
import {
  categoryLabel,
  messages,
  projectStatusLabel,
  qualificationStatusLabel,
  roleLabel,
  ticketStatusLabel,
  tierLabel,
  trainingLabel,
  warningText,
} from "@/src/shared/messages";
import type { DemoQualification, DemoProject, DemoTicket } from "./seed";
import { DEMO_ROLES, demoPermissions, demoQualified, ticketHref, useDemo, visibleTo } from "./store";
import { DemoBlogSubscription } from "./views-content";

const COPYRIGHT = "Copyright 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>";

export function ProjectsView() {
  const { state, actor, locale, createProject } = useDemo();
  const m = messages(locale);
  const canRegister = actor.capabilities.has("project.create");
  const [name, setName] = useState("");
  const [repoUrl, setRepoUrl] = useState("https://github.com/example/");
  const [tier, setTier] = useState<DemoProject["tier"]>("preapproved");
  const [conditions, setConditions] = useState("");

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    createProject({ name: name.trim(), repoUrl: repoUrl.trim(), tier, conditions: conditions.trim() });
    setName("");
    setConditions("");
  }

  return (
    <>
      <div className="heading-row">
        <h1>{m.projects}</h1>
        <InfoTip text={m.projectsLede} />
      </div>
      {canRegister ? (
        <form className="card stack" style={{ marginTop: 16, maxWidth: 640 }} onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="proj-name">{m.name}</label>
            <input id="proj-name" required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="proj-url">URL</label>
            <input id="proj-url" value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="proj-tier">{m.tier}</label>
            <select id="proj-tier" value={tier} onChange={(e) => setTier(e.target.value as DemoProject["tier"])}>
              <option value="preapproved">{tierLabel("preapproved", locale)}</option>
              <option value="conditional">{tierLabel("conditional", locale)}</option>
              <option value="individual">{tierLabel("individual", locale)}</option>
              <option value="prohibited">{tierLabel("prohibited", locale)}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="proj-cond">{m.conditions}</label>
            <input id="proj-cond" value={conditions} onChange={(e) => setConditions(e.target.value)} />
          </div>
          <div className="form-actions">
            <button type="submit" className="btn primary">
              {m.save}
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
                <th>{m.name}</th>
                <th>{m.tier}</th>
                <th>{m.status}</th>
                <th>{m.due}</th>
                <th>{m.warnings}</th>
              </tr>
            </thead>
            <tbody>
              {state.projects.map((project) => (
                <tr key={project.id}>
                  <td data-label={m.name}>
                    <Link href={"/projects/" + project.id}>{project.name}</Link>
                  </td>
                  <td data-label={m.tier}>{tierLabel(project.tier, locale)}</td>
                  <td data-label={m.status}>{projectStatusLabel(project.effectiveStatus, locale)}</td>
                  <td data-label={m.due}>{project.expiresOn ?? m.dash}</td>
                  <td data-label={m.warnings}>
                    {project.warnings.length > 0
                      ? project.warnings.map((w) => warningText(w.message, locale)).join(" / ")
                      : m.none}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export function ProjectDetailView({ id }: { id: string }) {
  const { state, actor, locale, refreshInsight } = useDemo();
  const m = messages(locale);
  const project = state.projects.find((p) => p.id === id);
  const [refreshed, setRefreshed] = useState(false);

  if (!project) {
    return (
      <>
        <p className="eyebrow">
          <Link href="/projects">{m.projects}</Link>
        </p>
        <h1>{m.notFound}</h1>
      </>
    );
  }

  return (
    <>
      <p className="eyebrow">
        <Link href="/projects">{m.projects}</Link>
      </p>
      <h1>{project.name}</h1>
      <p className="lede">
        <ExternalLink href={project.repoUrl}>{project.repoUrl}</ExternalLink>
      </p>
      {project.tier === "prohibited" ? <Callout title={m.prohibited}>{project.prohibitionReason}</Callout> : null}
      <section className="card" style={{ marginTop: 16 }}>
        <dl className="facts">
          <dt>{m.tier}</dt>
          <dd>{tierLabel(project.tier, locale)}</dd>
          <dt>{m.status}</dt>
          <dd>{projectStatusLabel(project.effectiveStatus, locale)}</dd>
          <dt>{m.due}</dt>
          <dd>{project.expiresOn ?? m.unset}</dd>
          <dt>{m.conditions}</dt>
          <dd>{project.conditions || m.dash}</dd>
          <dt>{m.license}</dt>
          <dd>{project.license}</dd>
          <dt>{m.scorecard}</dt>
          <dd>{project.scorecard}</dd>
          <dt>{m.lastActivity}</dt>
          <dd>{m.daysAgo(project.lastActivityDays)}</dd>
          <dt>{m.vulnerabilities}</dt>
          <dd>{project.vulnerabilities}</dd>
        </dl>
        {actor.capabilities.has("insight.manage") ? (
          <div className="form-actions" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                refreshInsight(project.id);
                setRefreshed(true);
              }}
            >
              {m.refreshInsight}
            </button>
            {refreshed ? <span className="muted">{m.insightUpdated}</span> : null}
          </div>
        ) : null}
      </section>
    </>
  );
}

function DemoQualificationCard({ item }: { item: DemoQualification }) {
  const { locale } = useDemo();
  return (
    <article className="card qual-card">
      <div className="heading-row">
        <Link href={"/qualifications/" + item.id}>
          <PersonName name={item.developerName} qualified={item.effectiveStatus === "qualified"} locale={locale} strong />
        </Link>
        <span className="muted">{qualificationStatusLabel(item.effectiveStatus, locale)}</span>
      </div>
      <div className="scope-row">
        {item.scopes.map((s) => (
          <span key={s} className="year-chip">
            {s}
          </span>
        ))}
        {item.platforms.map((p) => (
          <span key={p} className="muted">
            {p}
          </span>
        ))}
      </div>
    </article>
  );
}

export function QualificationsView() {
  const { state, actor, locale } = useDemo();
  const m = messages(locale);
  const router = useRouter();
  const seesAll = seesAllQualifications(actor.capabilities);
  useEffect(() => {
    if (!seesAll) router.replace("/account#qualification");
  }, [seesAll, router]);
  if (!seesAll) return null;
  const waiting = state.qualifications.filter((item) => item.effectiveStatus === "pending");
  return (
    <>
      <div className="heading-row">
        <h1>{m.qualificationsTitle}</h1>
        <InfoTip text={m.tipScope} />
      </div>
      <p className="lede">{m.qualificationsLede}</p>
      <TitledSection title={m.waitingQualifications} why={m.waitingQualificationsWhy} count={waiting.length} empty={m.waitingQualificationsEmpty}>
        {waiting.map((item) => <DemoQualificationCard key={item.id} item={item} />)}
      </TitledSection>
      <TitledSection title={m.allQualifications} why={m.allQualificationsWhy} count={state.qualifications.length} empty={m.emptyQualifications}>
        {state.qualifications.map((item) => <DemoQualificationCard key={item.id} item={item} />)}
      </TitledSection>
    </>
  );
}

function DemoOwnQualification() {
  const { state, actor, locale, applyQualification } = useDemo();
  const m = messages(locale);
  const [platform, setPlatform] = useState("GitHub");
  const [scope, setScope] = useState("docs");
  const own = state.qualifications.find((item) => item.userId === actor.id);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    applyQualification({ platforms: [platform], scopes: [scope] });
  }

  return (
    <section id="qualification" className="stack" style={{ marginTop: 24 }}>
      <div className="heading-row">
        <h2>{m.qualificationsTitle}</h2>
        <InfoTip text={m.tipScope} />
      </div>
      <p className="muted">{m.qualificationsLede}</p>
      {own ? <DemoQualificationCard item={own} /> : <p className="muted">{m.emptyQualifications}</p>}
      {own ? null : (
        <form className="card stack" style={{ marginTop: 16, maxWidth: 520 }} onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="qual-platform">Platform</label>
            <input id="qual-platform" value={platform} onChange={(e) => setPlatform(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="qual-scope">Scope</label>
            <select id="qual-scope" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="docs">docs</option>
              <option value="bugfix">bugfix</option>
              <option value="feature">feature</option>
            </select>
          </div>
          <div className="form-actions">
            <button type="submit" className="btn primary">
              {m.submit}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

export function QualificationDetailView({ id }: { id: string }) {
  const { state, actor, locale, decideQualification } = useDemo();
  const m = messages(locale);
  const item = visibleTo(actor, state).qualifications.find((q) => q.id === id);

  if (!item) {
    return (
      <>
        <p className="eyebrow">
          <Link href="/qualifications">{m.qualifications}</Link>
        </p>
        <h1>{m.notFound}</h1>
      </>
    );
  }

  return (
    <>
      <p className="eyebrow">
        <Link href="/qualifications">{m.qualifications}</Link>
      </p>
      <h1>
        <PersonName name={item.developerName} qualified={item.effectiveStatus === "qualified"} locale={locale} />
      </h1>
      <p className="muted">{m.qualificationsLede}</p>
      {item.userId === actor.id ? null : <p className="muted">{seesAllQualifications(actor.capabilities) ? m.allQualificationsWhy : m.assignedQualificationWhy}</p>}
      <section className="card" style={{ marginTop: 16 }}>
        <dl className="facts">
          <dt>{m.status}</dt>
          <dd>{qualificationStatusLabel(item.effectiveStatus, locale)}</dd>
          <dt>{m.trainingStatus}</dt>
          <dd>{trainingLabel(item.trainingState, locale)}</dd>
          <dt>{m.due}</dt>
          <dd>{item.expiresOn ?? m.dash}</dd>
          <dt>Platforms</dt>
          <dd>{item.platforms.join(", ")}</dd>
          <dt>Scopes</dt>
          <dd>{item.scopes.join(", ")}</dd>
        </dl>
        {actor.capabilities.has("qualification.review.ospo") ? (
          <div className="form-actions" style={{ marginTop: 12 }}>
            <button type="button" className="btn primary" onClick={() => decideQualification(item.id, "qualified")}>
              {m.approve}
            </button>
            <button type="button" className="btn" onClick={() => decideQualification(item.id, "revoked")}>
              {m.reject}
            </button>
          </div>
        ) : null}
      </section>
    </>
  );
}

export function TrainingView() {
  const { state, actor, locale, recordTraining } = useDemo();
  const m = messages(locale);
  const staff = actor.capabilities.has("training.manage");
  const own = state.trainings.find((t) => t.userId === actor.id);

  return (
    <>
      <div className="heading-row">
        <h1>{m.pageTraining}</h1>
        <InfoTip text={m.tipTraining} />
      </div>
      <OwnTraining
        locale={locale}
        courseId={state.settings.courseId}
        guideUrl={state.settings.guideUrl}
        status={trainingLabel(own?.state ?? "missing", locale)}
        expiresOn={own?.expiresOn ?? null}
        records={own?.completedOn && own.expiresOn ? [{ id: own.userId, courseId: state.settings.courseId, completedOn: own.completedOn, expiresOn: own.expiresOn }] : []}
      />
      {staff ? (
        <section className="card" style={{ marginTop: 16 }}>
          <h2>{m.trainingRoster}</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{m.name}</th>
                  <th>{m.trainingStatus}</th>
                  <th>{m.due}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {state.trainings.map((row) => (
                  <tr key={row.userId}>
                    <td data-label={m.name}>{row.name}</td>
                    <td data-label={m.trainingStatus}>{trainingLabel(row.state, locale)}</td>
                    <td data-label={m.due}>{row.expiresOn ?? m.dash}</td>
                    <td>
                      {row.state !== "satisfied" ? (
                        <button type="button" className="btn primary" onClick={() => recordTraining(row.userId)}>
                          {m.recordTraining}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
}

export function TicketsView() {
  const { state, actor, locale, createTicket } = useDemo();
  const m = messages(locale);
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("license");
  const [body, setBody] = useState("");

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const id = createTicket({ title: title.trim(), category, body: body.trim() });
    setTitle("");
    setBody("");
    router.push(ticketHref(id));
  }

  return (
    <>
      <div className="heading-row">
        <h1>{m.tickets}</h1>
        <InfoTip text={m.ticketsLede} />
      </div>
      <form className="card stack" style={{ marginTop: 16, maxWidth: 640 }} onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="tkt-title">{m.title}</label>
          <input id="tkt-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="tkt-cat">{m.inquiryCategory}</label>
          <select id="tkt-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="license">license</option>
            <option value="contribution">contribution</option>
            <option value="event">event</option>
            <option value="other">other</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="tkt-body">{m.contents}</label>
          <textarea id="tkt-body" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <div className="form-actions">
          <button type="submit" className="btn primary">
            {m.submit}
          </button>
        </div>
      </form>
      <section className="card" style={{ marginTop: 16 }}>
        <h2>{m.list}</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{m.title}</th>
                <th>{m.inquiryCategory}</th>
                <th>{m.status}</th>
                <th>{m.requester}</th>
              </tr>
            </thead>
            <tbody>
              {visibleTo(actor, state).tickets.map((ticket) => (
                <tr key={ticket.id}>
                  <td data-label={m.title}>
                    <Link href={ticketHref(ticket.id)}>{ticket.title}</Link>
                  </td>
                  <td data-label={m.inquiryCategory}>{ticket.category}</td>
                  <td data-label={m.status}>{ticketStatusLabel(ticket.status, locale)}</td>
                  <td data-label={m.requester}>
                    <PersonName name={ticket.requesterName} qualified={demoQualified(state).has(ticket.requesterId)} locale={locale} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export function TicketDetailView({ id }: { id?: string }) {
  const { state, actor, locale, updateTicket } = useDemo();
  const m = messages(locale);
  const search = useSearchParams();
  const resolvedId = id ?? search.get("id") ?? "";
  const ticket = visibleTo(actor, state).tickets.find((t) => t.id === resolvedId);
  const [status, setStatus] = useState<DemoTicket["status"]>(ticket?.status ?? "in_progress");
  const [reply, setReply] = useState(ticket?.reply ?? "");

  if (!ticket) {
    return (
      <>
        <p className="eyebrow">
          <Link href="/tickets">{m.tickets}</Link>
        </p>
        <h1>{m.notFound}</h1>
      </>
    );
  }

  return (
    <>
      <p className="eyebrow">
        <Link href="/tickets">{m.tickets}</Link>
      </p>
      <h1>{ticket.title}</h1>
      <p className="meta">
        <span>{ticketStatusLabel(ticket.status, locale)}</span>
        <span>{ticket.requesterName}</span>
        <span>{formatDateTime(ticket.updatedAt)}</span>
      </p>
      <section className="card" style={{ marginTop: 16 }}>
        <p>{ticket.body}</p>
        {ticket.reply ? (
          <p className="muted" style={{ marginTop: 12 }}>
            OSPO: {ticket.reply}
          </p>
        ) : null}
      </section>
      {actor.capabilities.has("ticket.manage") ? (
        <form
          className="card stack"
          style={{ marginTop: 16, maxWidth: 640 }}
          onSubmit={(e) => {
            e.preventDefault();
            updateTicket(ticket.id, status, reply);
          }}
        >
          <div className="field">
            <label htmlFor="tkt-status">{m.status}</label>
            <select id="tkt-status" value={status} onChange={(e) => setStatus(e.target.value as DemoTicket["status"])}>
              <option value="new">{ticketStatusLabel("new", locale)}</option>
              <option value="in_progress">{ticketStatusLabel("in_progress", locale)}</option>
              <option value="resolved">{ticketStatusLabel("resolved", locale)}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="tkt-reply">{m.comment}</label>
            <textarea id="tkt-reply" rows={3} value={reply} onChange={(e) => setReply(e.target.value)} />
          </div>
          <div className="form-actions">
            <button type="submit" className="btn primary">
              {m.save}
            </button>
          </div>
        </form>
      ) : null}
    </>
  );
}

export function AmountsView() {
  const { state, actor, locale } = useDemo();
  const m = messages(locale);
  const [year, setYear] = useState("");

  if (!actor.capabilities.has("amounts.read")) {
    return (
      <>
        <h1>{m.pageAmounts}</h1>
        <p>{m.amountsDenied}</p>
      </>
    );
  }

  const items = useMemo(
    () => state.amounts.filter((a) => (!year ? true : String(a.fiscalYear) === year)),
    [state.amounts, year],
  );
  const total = items.reduce((sum, a) => sum + a.amountJpy, 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{m.pageAmounts}</h1>
          <p className="muted">
            {m.fiscalYearLabel} · {formatYen(total)}
          </p>
        </div>
        <div className="form-actions">
          <Link className="btn" href="/amounts/new">
            {m.manualEntry}
          </Link>
          <Link className="btn primary" href="/amounts/import">
            {m.csvImport}
          </Link>
        </div>
      </div>

      <div className="filters card" style={{ margin: "16px 0" }}>
        <div className="field">
          <label htmlFor="amt-year">{m.year}</label>
          <select id="amt-year" value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="">{m.all}</option>
            <option value="2026">2026</option>
            <option value="2025">2025</option>
          </select>
        </div>
      </div>

      <section className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{m.year}</th>
                <th>{m.title}</th>
                <th>{m.amounts}</th>
                <th>{m.date}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td data-label={m.year}>{m.fiscalYear(item.fiscalYear)}</td>
                  <td data-label={m.title}>
                    {item.title} ({categoryLabel(item.category, locale)})
                  </td>
                  <td data-label={m.amounts}>{formatYen(item.amountJpy)}</td>
                  <td data-label={m.date}>{item.occurredOn}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export function NewAmountView() {
  const { actor, locale, createAmount } = useDemo();
  const m = messages(locale);
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [amountJpy, setAmountJpy] = useState("50000");
  const [category, setCategory] = useState<"sponsor" | "exhibit">("sponsor");

  if (!actor.capabilities.has("amounts.manage")) {
    return (
      <>
        <h1>{m.manualAmountTitle}</h1>
        <p>{m.amountsDenied}</p>
      </>
    );
  }

  return (
    <>
      <p className="eyebrow">
        <Link href="/amounts">{m.amounts}</Link>
      </p>
      <h1>{m.manualEntry}</h1>
      <form
        className="card stack"
        style={{ maxWidth: 640, marginTop: 16 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          createAmount({
            fiscalYear: 2026,
            category,
            title: title.trim(),
            counterparty: counterparty.trim() || "Partner",
            amountJpy: Number(amountJpy) || 0,
            occurredOn: new Date().toISOString().slice(0, 10),
            referenceNo: "DEMO-" + Date.now(),
            note: "",
          });
          router.push("/amounts");
        }}
      >
        <div className="field">
          <label htmlFor="ma-title">{m.title}</label>
          <input id="ma-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ma-cat">{m.type}</label>
          <select id="ma-cat" value={category} onChange={(e) => setCategory(e.target.value as "sponsor" | "exhibit")}>
            <option value="sponsor">{categoryLabel("sponsor", locale)}</option>
            <option value="exhibit">{categoryLabel("exhibit", locale)}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="ma-cp">{locale === "ja" ? "相手先" : "Counterparty"}</label>
          <input id="ma-cp" value={counterparty} onChange={(e) => setCounterparty(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ma-jpy">JPY</label>
          <input id="ma-jpy" type="number" min={0} value={amountJpy} onChange={(e) => setAmountJpy(e.target.value)} />
        </div>
        <div className="form-actions">
          <button type="submit" className="btn primary">
            {m.save}
          </button>
        </div>
      </form>
    </>
  );
}

export function ImportAmountsView() {
  const { actor, locale } = useDemo();
  const m = messages(locale);
  if (!actor.capabilities.has("amounts.manage")) {
    return (
      <>
        <h1>{m.csvImport}</h1>
        <p>{m.amountsDenied}</p>
      </>
    );
  }
  return (
    <>
      <p className="eyebrow">
        <Link href="/amounts">{m.amounts}</Link>
      </p>
      <h1>{m.csvImport}</h1>
      <section className="card" style={{ marginTop: 16 }}>
        <p className="muted">
          {locale === "ja"
            ? "静的デモではブラウザ内のみ動作するため、CSV サーバー取込は省略しています。手入力フォームで金額追加を試せます。"
            : "Server-side CSV import is disabled in the browser-only static demo. Use manual entry to add records."}
        </p>
        <p style={{ marginTop: 12 }}>
          <Link className="btn primary" href="/amounts/new">
            {m.manualEntry}
          </Link>
        </p>
      </section>
    </>
  );
}

export function SettingsView() {
  const { state, actor, locale, updateSettings } = useDemo();
  const m = messages(locale);
  const [saved, setSaved] = useState(false);

  if (!actor.capabilities.has("settings.manage")) {
    return (
      <>
        <h1>{m.pageSettings}</h1>
        <p>{m.settingsDenied}</p>
      </>
    );
  }

  return (
    <>
      <div className="heading-row">
        <h1>{m.pageSettings}</h1>
        <InfoTip text={m.tipHash} />
      </div>
      <div className="grid-2" style={{ marginTop: 16 }}>
        <form
          className="card stack"
          onSubmit={(e) => {
            e.preventDefault();
            setSaved(true);
          }}
        >
          <div className="field">
            <label>
              <input
                type="checkbox"
                checked={state.settings.managerApproval}
                onChange={(e) => updateSettings({ managerApproval: e.target.checked })}
              />{" "}
              {m.managerApproval}
            </label>
          </div>
          <div className="field">
            <label>
              <input
                type="checkbox"
                checked={state.settings.legalPublication}
                onChange={(e) => updateSettings({ legalPublication: e.target.checked })}
              />{" "}
              {m.legalPublication}
            </label>
          </div>
          <div className="field">
            <label>
              <input
                type="checkbox"
                checked={state.settings.fastRouteEnabled}
                onChange={(e) => updateSettings({ fastRouteEnabled: e.target.checked })}
              />{" "}
              {m.notesTitle}
            </label>
          </div>
          <div className="form-actions">
            <button type="submit" className="btn primary">
              {m.save}
            </button>
            {saved ? <span className="muted">{m.settingsSaved}</span> : null}
          </div>
        </form>

        <section className="card">
          <h2>{m.users}</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{m.name}</th>
                  <th>{m.email}</th>
                  <th>{m.roleSelect}</th>
                </tr>
              </thead>
              <tbody>
                {state.users.map((u) => (
                  <tr key={u.id}>
                    <td data-label={m.name}>{u.name}</td>
                    <td data-label={m.email}>{u.email}</td>
                    <td data-label={m.roleSelect}>{roleLabel(u.role, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
      <section className="card" style={{ marginTop: 16 }}>
        <div className="heading-row">
          <h2>{m.permissionsEffective}</h2>
          <InfoTip text={m.permissionsTip} />
        </div>
        {state.users.map((user) => (
          <details key={user.id} className="fold">
            <summary>{user.name}</summary>
            <PermissionList permissions={demoPermissions(user)} />
          </details>
        ))}
      </section>
      <section className="card" style={{ marginTop: 16 }}>
        <h2>{m.roleTable}</h2>
        <RoleTable roles={DEMO_ROLES.roles} baseline={DEMO_ROLES.baseline} />
      </section>
    </>
  );
}

export function AccountView() {
  const { actor, locale } = useDemo();
  const m = messages(locale);
  return (
    <>
      <h1>{m.accountTitle}</h1>
      <section className="card" style={{ marginTop: 16, maxWidth: 560 }}>
        <dl className="facts">
          <dt>{m.name}</dt>
          <dd>{actor.name}</dd>
          <dt>{m.email}</dt>
          <dd>{actor.email}</dd>
          <dt>{m.roleSelect}</dt>
          <dd>{actor.roles.map((r) => roleLabel(r, locale)).join(", ")}</dd>
        </dl>
      </section>
      <section className="card" style={{ marginTop: 16 }}>
        <div className="heading-row">
          <h2>{m.permissionsMine}</h2>
          <InfoTip text={m.permissionsTip} />
        </div>
        <PermissionList permissions={demoPermissions(actor)} />
      </section>
      <DemoOwnQualification />
      <DemoBlogSubscription />
      <div style={{ marginTop: 16 }}>
        <DemoMcpSection />
      </div>
    </>
  );
}

export function LicensesView() {
  const { locale } = useDemo();
  const m = messages(locale);
  const packages = (notices.packages ?? []) as NoticePackage[];
  return (
    <>
      <h1>{m.licensesTitle}</h1>
      <p className="lede">{m.licensesLede}</p>
      <section className="card">
        <dl className="facts">
          <dt>{m.copyrightLabel}</dt>
          <dd>{COPYRIGHT}</dd>
          <dt>{m.packageLicense}</dt>
          <dd>
            {m.codeLicense} {m.docsLicense}
          </dd>
        </dl>
      </section>
      <LicensesBoard packages={packages} />
    </>
  );
}

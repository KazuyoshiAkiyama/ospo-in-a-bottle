"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/badge";
import { CfpWorkspace, type CfpAdapter, type CfpModel } from "@/components/cfp-workspace";
import { BoardGlyph, CfpCountdown, DateBlock, EventBoard, formatGlyph, MyStateChip, type BoardEvent } from "@/components/event-board";
import { ExternalLink } from "@/components/external-link";
import { InfoTip } from "@/components/info-tip";
import { demoQualified, appHref, cfpHref, eventHref, useDemo, type DemoActor } from "@/src/demo/store";
import type { DemoApplication, DemoCfpDraft, DemoEvent, DemoState, DemoUser } from "@/src/demo/seed";
import { isPastEvent, myEventState, normalizeFormat, parseLimits } from "@/src/shared/event-catalog";
import { cfpResultLabel, eventMessages, formatLabel } from "@/src/shared/event-messages";
import { eventStatusLabel, messages, statusLabel, typeLabel } from "@/src/shared/messages";

export function demoToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function serverStatus(status: DemoEvent["status"]): string {
  return status === "recommended" ? "candidate" : status === "closed" ? "archived" : status;
}

function appsFor(state: DemoState, actor: DemoUser, eventId: string): DemoApplication[] {
  return state.applications.filter((app) => app.eventId === eventId && app.applicantId === actor.id);
}

function draftFor(state: DemoState, actor: DemoUser, eventId: string): DemoCfpDraft | undefined {
  return (state.cfpDrafts ?? []).find((d) => d.eventId === eventId && d.userId === actor.id);
}

function toBoard(state: DemoState, actor: DemoUser, event: DemoEvent, locale: "ja" | "en"): BoardEvent {
  const mine = appsFor(state, actor, event.id);
  return {
    id: event.id,
    href: eventHref(event.id),
    title: event.title,
    status: serverStatus(event.status),
    statusLabel: eventStatusLabel(serverStatus(event.status), locale),
    startsOn: event.startsOn,
    endsOn: event.endsOn ?? "",
    location: event.location,
    organizer: event.organizer ?? "",
    format: normalizeFormat(event.format, event.location),
    cfpDeadline: event.cfpDeadline ?? "",
    myState: myEventState(mine),
    hasCfpDraft: Boolean(draftFor(state, actor, event.id)),
  };
}

function cfpAccess(actor: DemoActor, draft: DemoCfpDraft): "owner" | "reader" | null {
  if (draft.userId === actor.id) return actor.capabilities.has("cfp.write.own") ? "owner" : null;
  const reads = actor.capabilities.has("cfp.review") || (actor.capabilities.has("cfp.comment") && draft.sharedWith.includes(actor.id));
  return reads ? "reader" : null;
}

export function DemoEventsView() {
  const { state, actor, locale, createEvent } = useDemo();
  const m = messages(locale);
  const em = eventMessages(locale);
  const router = useRouter();
  const manages = actor.capabilities.has("events.manage");
  const [title, setTitle] = useState("");
  const [startsOn, setStartsOn] = useState("2027-03-10");
  const [location, setLocation] = useState("Tokyo, Japan");
  const [url, setUrl] = useState("https://example.com/event");
  const [description, setDescription] = useState("");
  const today = demoToday();

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const id = createEvent({ title: title.trim(), startsOn, location: location.trim(), url: url.trim(), description: description.trim(), publish: manages });
    router.push(eventHref(id));
  }

  const visible = state.events.filter((e) => actor.capabilities.has("events.organizer.read") || e.status !== "recommended");
  const listed = visible.filter((e) => e.status !== "recommended");
  const candidates = visible.filter((e) => e.status === "recommended");
  const drafts = (state.cfpDrafts ?? []).filter((d) => cfpAccess(actor, d) === "owner" || d.sharedWith.includes(actor.id));

  return (
    <>
      <h1>{m.navEvents}</h1>
      <EventBoard events={listed.map((e) => toBoard(state, actor, e, locale))} today={today} />

      {candidates.length > 0 ? (
        <section className="card" style={{ marginTop: 24 }}>
          <h2>{em.candidates}</h2>
          <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {candidates.map((event) => (
              <li key={event.id} className="ev-progress-item">
                <Link href={eventHref(event.id)}>{event.title}</Link>
                <span className="ev-chip">{eventStatusLabel(serverStatus(event.status), locale)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="card" style={{ marginTop: 16 }}>
        <h2>{em.myCfp}</h2>
        {drafts.length === 0 ? <p className="muted">{em.noCfp}</p> : null}
        <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {drafts.map((draft) => {
            const event = state.events.find((e) => e.id === draft.eventId);
            return (
              <li key={draft.id} className="ev-progress-item">
                <Link href={cfpHref(draft.id)}>{draft.title || event?.title}</Link>
                <span className="muted">{event?.title}</span>
                <span className="ev-chip">{cfpResultLabel(draft.result, locale)}</span>
                {draft.userId !== actor.id ? <span className="ev-chip">{em.draftOf(draft.ownerName)}</span> : null}
              </li>
            );
          })}
        </ul>
      </section>

      <details className="card" style={{ marginTop: 16 }}>
        <summary style={{ cursor: "pointer", fontWeight: 600, minHeight: 44, display: "flex", alignItems: "center" }}>
          {manages ? m.eventPublish : m.eventRecommend}
        </summary>
        <form className="stack" style={{ marginTop: 12, maxWidth: 640 }} onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="evt-title">{m.eventName}</label>
            <input id="evt-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="evt-date">{m.date}</label>
              <input id="evt-date" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="evt-loc">{m.location}</label>
              <input id="evt-loc" value={location} onChange={(e) => setLocation(e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="evt-url">URL</label>
            <input id="evt-url" value={url} onChange={(e) => setUrl(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="evt-desc">{m.contents}</label>
            <textarea id="evt-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="form-actions">
            <button type="submit" className="btn primary">{manages ? m.publish : m.recommend}</button>
          </div>
        </form>
      </details>
    </>
  );
}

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

function DemoCatalogSettings({ event }: { event: DemoEvent }) {
  const { locale, updateEventCatalog } = useDemo();
  const em = eventMessages(locale);
  const limits = parseLimits(event.cfpLimits ?? {});
  const [form, setForm] = useState({
    format: normalizeFormat(event.format, event.location) as string,
    cfpUrl: event.cfpUrl ?? "",
    cfpDeadline: event.cfpDeadline ?? "",
    endsOn: event.endsOn ?? "",
    title: String(limits.title),
    abstract: String(limits.abstract),
    bio: String(limits.bio),
  });
  const [saved, setSaved] = useState(false);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value });
  return (
    <details className="card" style={{ marginTop: 16 }}>
      <summary className="ev-section-title" style={{ cursor: "pointer", fontSize: "var(--text-headline)" }}>{em.catalogSettings}</summary>
      <form
        className="stack"
        style={{ marginTop: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          updateEventCatalog(event.id, {
            format: form.format as DemoEvent["format"],
            cfpUrl: form.cfpUrl,
            cfpDeadline: form.cfpDeadline,
            endsOn: form.endsOn,
            cfpLimits: { title: Number(form.title) || undefined, abstract: Number(form.abstract) || undefined, bio: Number(form.bio) || undefined },
          });
          setSaved(true);
        }}
      >
        <div className="grid-2">
          <div className="field">
            <label htmlFor="evFormat">{em.format}</label>
            <select id="evFormat" value={form.format} onChange={set("format")}>
              <option value="">–</option>
              <option value="onsite">{em.onsite}</option>
              <option value="online">{em.online}</option>
              <option value="hybrid">{em.hybrid}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="evEnds">{em.endsOn}</label>
            <input id="evEnds" type="date" value={form.endsOn} onChange={set("endsOn")} />
          </div>
          <div className="field">
            <label htmlFor="evCfpUrl">{em.cfpUrl}</label>
            <input id="evCfpUrl" value={form.cfpUrl} placeholder="https://" onChange={set("cfpUrl")} />
          </div>
          <div className="field">
            <label htmlFor="evCfpDeadline">{em.cfpDeadline}</label>
            <input id="evCfpDeadline" type="date" value={form.cfpDeadline} onChange={set("cfpDeadline")} />
          </div>
          <div className="field">
            <label htmlFor="evLimTitle">{em.limitTitle}</label>
            <input id="evLimTitle" type="number" min={1} value={form.title} onChange={set("title")} />
          </div>
          <div className="field">
            <label htmlFor="evLimAbstract">{em.limitAbstract}</label>
            <input id="evLimAbstract" type="number" min={1} value={form.abstract} onChange={set("abstract")} />
          </div>
          <div className="field">
            <label htmlFor="evLimBio">{em.limitBio}</label>
            <input id="evLimBio" type="number" min={1} value={form.bio} onChange={set("bio")} />
          </div>
        </div>
        {saved ? <p className="muted">{em.saved}</p> : null}
        <div className="form-actions">
          <button className="btn primary" type="submit">{em.save}</button>
        </div>
      </form>
    </details>
  );
}

export function DemoEventDetailView({ id }: { id?: string }) {
  const demo = useDemo();
  const { state, actor, locale } = demo;
  const m = messages(locale);
  const em = eventMessages(locale);
  const router = useRouter();
  const search = useSearchParams();
  const resolvedId = id ?? search.get("id") ?? "";
  const event = state.events.find((e) => e.id === resolvedId);
  const today = demoToday();

  if (!event) {
    return (
      <>
        <p className="eyebrow"><Link href="/events">{m.navEvents}</Link></p>
        <h1>{m.notFound}</h1>
      </>
    );
  }

  const manages = actor.capabilities.has("events.manage");
  const board = toBoard(state, actor, event, locale);
  const mine = appsFor(state, actor, event.id);
  const open = (type: string) => mine.find((app) => app.type === type && app.status !== "rejected");
  const attendance = open("event_attendance");
  const talk = open("event_talk");
  const draft = draftFor(state, actor, event.id);
  const canApply = event.status === "published" && !isPastEvent(event, today) && actor.capabilities.has("events.apply");
  const fmt = formatLabel(board.format, locale);
  const start = (type: "event_attendance" | "event_talk") => {
    const appId = demo.createEventApplication({ eventId: event.id, type, data: type === "event_talk" ? { talkTitle: "", abstract: "" } : { purpose: "" } });
    router.push(appHref(appId));
  };
  const openCfp = () => {
    const draftId = draft?.id ?? demo.saveCfpDraft(event.id, {});
    router.push(cfpHref(draftId));
  };
  const linked = state.applications.filter((app) => app.eventId === event.id);
  const cfpDrafts = (state.cfpDrafts ?? []).filter((d) => d.eventId === event.id && actor.capabilities.has("cfp.review"));

  return (
    <>
      <p className="eyebrow"><Link href="/events">{m.navEvents}</Link></p>
      <div className="ev-hero">
        <DateBlock date={event.startsOn} locale={locale} />
        <div>
          <h1>{event.title}</h1>
          <p className="ev-card-chips" style={{ marginTop: 8 }}>
            <span className="ev-chip">{eventStatusLabel(serverStatus(event.status), locale)}</span>
            {event.location || fmt ? (
              <span className="ev-chip">
                <BoardGlyph name={formatGlyph(board.format)} />
                {[event.location, fmt && fmt !== event.location ? fmt : ""].filter(Boolean).join(" · ")}
              </span>
            ) : null}
            <CfpCountdown deadline={board.cfpDeadline} open={event.status === "published" && Boolean(board.cfpDeadline) && board.cfpDeadline >= today} today={today} />
            <MyStateChip state={board.myState} />
          </p>
        </div>
      </div>
      <p style={{ marginTop: 12 }}>
        <ExternalLink href={event.url}>{event.url}</ExternalLink>
        {event.organizer ? <span className="muted"> · {event.organizer}</span> : null}
      </p>
      {event.description ? <p className="muted">{event.description}</p> : null}
      {manages && event.status !== "published" ? (
        <div className="form-actions">
          <button type="button" className="btn primary" onClick={() => demo.publishEvent(event.id)}>{m.publish}</button>
        </div>
      ) : null}

      {canApply || draft ? (
        <div className="ev-actions">
          {canApply ? (
            attendance ? (
              <Link className="ev-action" href={appHref(attendance.id)}>
                <BoardGlyph name="ticket" />
                <strong>{em.openRequest}</strong>
                <small>{em.attend}</small>
              </Link>
            ) : (
              <button className="ev-action" type="button" onClick={() => start("event_attendance")}>
                <BoardGlyph name="ticket" />
                <strong>{em.attend}</strong>
              </button>
            )
          ) : null}
          {canApply ? (
            talk ? (
              <Link className="ev-action" href={appHref(talk.id)}>
                <BoardGlyph name="mic" />
                <strong>{em.openRequest}</strong>
                <small>{em.talk}</small>
              </Link>
            ) : (
              <button className="ev-action" type="button" onClick={() => start("event_talk")}>
                <BoardGlyph name="mic" />
                <strong>{em.talk}</strong>
              </button>
            )
          ) : null}
          {canApply || draft ? (
            <button className="ev-action" type="button" onClick={openCfp}>
              <BoardGlyph name="cfp" />
              <strong>{em.cfpHelp}</strong>
            </button>
          ) : null}
        </div>
      ) : null}

      {mine.length > 0 ? (
        <section className="card ev-progress">
          <div className="heading-row">
            <h2 style={{ margin: 0 }}>{em.progress}</h2>
            <InfoTip text={em.statusTip} />
          </div>
          {mine.map((app) => (
            <DemoProgressRow key={app.id} app={app} />
          ))}
        </section>
      ) : null}

      {manages ? <DemoCatalogSettings event={event} /> : null}

      {actor.capabilities.has("events.organizer.read") ? (
        <section className="card" style={{ marginTop: 16 }}>
          <h2><BoardGlyph name="people" /> {em.organizer}</h2>
          {([
            [em.applicants, "event_attendance"],
            [em.speakers, "event_talk"],
            [em.sponsors, "sponsorship"],
          ] as const).map(([label, type]) => {
            const rows = linked.filter((app) => app.type === type);
            return (
              <div key={type} style={{ marginTop: 12 }}>
                <h3>{label} <span className="count">{rows.length}</span></h3>
                {rows.length === 0 ? <p className="muted">{m.empty}</p> : (
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>{em.person}</th><th>{m.status}</th><th>{em.details}</th></tr></thead>
                      <tbody>
                        {rows.map((app) => (
                          <tr key={app.id}>
                            <td data-label={em.person}>{app.applicantName}</td>
                            <td data-label={m.status}><Badge status={app.status}>{statusLabel(app.status, locale)}</Badge></td>
                            <td data-label={em.details}><Link href={appHref(app.id)}>{String(app.data.talkTitle || em.openRequest)}</Link></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
          {cfpDrafts.length > 0 ? (
            <div style={{ marginTop: 12 }}>
              <h3>{em.cfpDraftsCol} <span className="count">{cfpDrafts.length}</span></h3>
              <ul className="stack" style={{ listStyle: "none", padding: 0 }}>
                {cfpDrafts.map((d) => (
                  <li key={d.id} className="ev-progress-item">
                    <Link href={cfpHref(d.id)}>{d.ownerName}</Link>
                    <span>{d.title}</span>
                    <span className="ev-chip">{cfpResultLabel(d.result, locale)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );
}

function DemoProgressRow({ app }: { app: DemoApplication }) {
  const { actor, locale, updateApplicationData, transitionApplication } = useDemo();
  const m = messages(locale);
  const em = eventMessages(locale);
  const editable = app.applicantId === actor.id && (app.status === "draft" || app.status === "returned");
  const key = app.type === "event_talk" ? "talkTitle" : "purpose";
  const [value, setValue] = useState(String(app.data[key] ?? ""));
  const [abstract, setAbstract] = useState(String(app.data.abstract ?? ""));
  return (
    <div className="ev-progress-item" style={{ alignItems: "flex-start" }}>
      <BoardGlyph name={app.type === "event_talk" ? "mic" : "ticket"} />
      <Link href={appHref(app.id)}>{typeLabel(app.type, locale)}</Link>
      <Steps status={app.status} />
      <Badge status={app.status}>{statusLabel(app.status, locale)}</Badge>
      {editable ? (
        <div className="stack" style={{ flexBasis: "100%" }}>
          <div className="field">
            <label htmlFor={`demo-${app.id}`}>{app.type === "event_talk" ? em.titleField : locale === "ja" ? "参加の目的" : "Purpose of attendance"}</label>
            <input id={`demo-${app.id}`} value={value} onChange={(e) => setValue(e.target.value)} />
          </div>
          {app.type === "event_talk" ? (
            <div className="field">
              <label htmlFor={`demo-abs-${app.id}`}>{em.abstractField}</label>
              <textarea id={`demo-abs-${app.id}`} rows={3} value={abstract} onChange={(e) => setAbstract(e.target.value)} />
            </div>
          ) : null}
          <div className="form-actions">
            <button type="button" className="btn" onClick={() => updateApplicationData(app.id, app.type === "event_talk" ? { talkTitle: value, abstract } : { purpose: value })}>{em.save}</button>
            <button
              type="button"
              className="btn primary"
              disabled={!value.trim() || (app.type === "event_talk" && !abstract.trim())}
              onClick={() => {
                updateApplicationData(app.id, app.type === "event_talk" ? { talkTitle: value, abstract } : { purpose: value });
                transitionApplication(app.id, "submit");
              }}
            >
              {m.submit}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function DemoCfpView({ id }: { id?: string }) {
  const demo = useDemo();
  const { state, actor, locale } = demo;
  const m = messages(locale);
  const search = useSearchParams();
  const resolvedId = id ?? search.get("id") ?? "";
  const draft = (state.cfpDrafts ?? []).find((d) => d.id === resolvedId);
  if (!draft || !cfpAccess(actor, draft)) {
    return (
      <>
        <p className="eyebrow"><Link href="/events">{m.navEvents}</Link></p>
        <h1>{m.notFound}</h1>
      </>
    );
  }
  const event = state.events.find((e) => e.id === draft.eventId);
  const owner = draft.userId === actor.id;
  const model: CfpModel = {
    id: draft.id,
    eventId: draft.eventId,
    eventTitle: event?.title ?? "",
    eventHref: event ? eventHref(event.id) : "/events",
    cfpUrl: event?.cfpUrl || event?.url || "",
    cfpDeadline: event?.cfpDeadline ?? "",
    limits: parseLimits(event?.cfpLimits ?? {}),
    ownerId: draft.userId,
    ownerName: draft.ownerName,
    qualified: [...demoQualified(state)],
    title: draft.title,
    abstract: draft.abstract,
    audience: draft.audience,
    takeaways: draft.takeaways,
    outline: draft.outline,
    bio: draft.bio,
    talkLength: draft.talkLength,
    talkFormat: draft.talkFormat,
    checklist: draft.checklist,
    result: draft.result,
    applicationId: draft.applicationId,
    applicationHref: draft.applicationId ? appHref(draft.applicationId) : null,
    shares: draft.sharedWith.map((userId) => ({ userId, name: state.users.find((u) => u.id === userId)?.name ?? userId })),
    comments: draft.comments.map((c) => ({ id: c.id, authorId: c.authorId, authorName: c.authorName, body: c.body, createdAt: c.at })),
    canEdit: owner,
  };
  const adapter: CfpAdapter = {
    save: async ({ fields, checklist, result, saveBioAsDefault }) => {
      if (!owner) return "CFPの下書きを編集できるのは本人だけです";
      demo.saveCfpDraft(draft.eventId, { ...(fields as Partial<DemoCfpDraft>), checklist, result: result as DemoCfpDraft["result"] }, saveBioAsDefault);
      return null;
    },
    share: owner
      ? async (userId, remove) => {
          demo.shareCfpDraft(draft.id, userId, remove);
          return null;
        }
      : undefined,
    comment: async (body) => {
      demo.commentCfpDraft(draft.id, body);
      return null;
    },
    toTalk: async () => {
      if (!owner || !event) return { error: "操作が不正です" };
      const existing = state.applications.find((app) => app.eventId === event.id && app.type === "event_talk" && app.applicantId === actor.id && app.status !== "rejected");
      const appId = existing?.id ?? demo.createEventApplication({ eventId: event.id, type: "event_talk", data: { talkTitle: draft.title, abstract: draft.abstract } });
      if (existing && (existing.status === "draft" || existing.status === "returned")) {
        demo.updateApplicationData(existing.id, {
          talkTitle: String(existing.data.talkTitle || draft.title),
          abstract: String(existing.data.abstract || draft.abstract),
        });
      }
      demo.linkCfpApplication(draft.id, appId);
      return { href: appHref(appId) };
    },
  };
  const candidates = state.users.filter((u) => u.id !== actor.id).map((u) => ({ id: u.id, name: u.name }));
  return <CfpWorkspace key={draft.id + actor.id} model={model} adapter={adapter} candidates={candidates} today={demoToday()} />;
}

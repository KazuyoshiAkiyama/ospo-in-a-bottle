"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { useMemo, useState } from "react";
import { useLocale } from "@/components/locale";
import { InfoTip } from "@/components/info-tip";
import { eventMessages, formatLabel, myStateLabel } from "@/src/shared/event-messages";
import { formatGlyph, cfpIsOpen, daysBetween, isPastEvent, myEventState, type MyEventState } from "@/src/shared/event-catalog";

export type BoardEvent = {
  id: string;
  href: string;
  title: string;
  status: string;
  statusLabel: string;
  startsOn: string;
  endsOn: string;
  location: string;
  organizer: string;
  format: string;
  cfpDeadline: string;
  myState: MyEventState;
  hasCfpDraft: boolean;
};

export function BoardGlyph({ name }: { name: "calendar" | "pin" | "online" | "hybrid" | "cfp" | "mic" | "ticket" | "people" | "check" | "search" | "copy" }) {
  const paths: Record<string, React.ReactNode> = {
    calendar: <><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /></>,
    pin: <><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>,
    online: <><rect x="3" y="5" width="18" height="12" rx="2" /><path d="M8 20h8M12 17v3" /></>,
    hybrid: <><rect x="3" y="5" width="12" height="9" rx="1.5" /><path d="M17 9.5c2.5 1.2 3.5 3.4 3.5 6.5M15.5 21h5" /><circle cx="18" cy="18.5" r="1" /></>,
    cfp: <><path d="M4 10v4l11 4V6L4 10z" /><path d="M15 8.5a3.5 3.5 0 0 1 0 7M7 14.5V19" /></>,
    mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></>,
    ticket: <><path d="M4 7.5A1.5 1.5 0 0 1 5.5 6h13A1.5 1.5 0 0 1 20 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16.5V14a2 2 0 0 0 0-4z" /><path d="M13 6v12" strokeDasharray="2 2" /></>,
    people: <><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><circle cx="16.5" cy="9.5" r="2.3" /><path d="M15.5 14.5a4.5 4.5 0 0 1 5 4.5" /></>,
    check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
    search: <><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  };
  return (
    <svg className="ev-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

export function MyStateChip({ state }: { state: MyEventState }) {
  const locale = useLocale();
  if (state === "none") return null;
  return <span className={`ev-chip ev-state ev-state-${state}`}>{myStateLabel(state, locale)}</span>;
}

export function CfpCountdown({ deadline, open, today }: { deadline: string; open: boolean; today: string }) {
  const locale = useLocale();
  const m = eventMessages(locale);
  if (!deadline) return null;
  const left = daysBetween(today, deadline);
  if (!open) return <span className="ev-chip ev-cfp ev-cfp-closed"><BoardGlyph name="cfp" />{m.cfpClosed}</span>;
  return (
    <span className={`ev-chip ev-cfp${left <= 3 ? " ev-cfp-soon" : ""}`} title={`${m.cfpDeadline}: ${deadline}`}>
      <BoardGlyph name="cfp" />
      {m.cfpIn(left)}
    </span>
  );
}

export function DateBlock({ date, locale }: { date: string; locale: "ja" | "en" }) {
  if (!date) return <div className="ev-date" aria-hidden="true"><span className="ev-date-day">–</span></div>;
  const d = new Date(`${date}T00:00:00Z`);
  const month = new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en-US", { month: locale === "ja" ? "numeric" : "short", timeZone: "UTC" }).format(d);
  const weekday = new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en-US", { weekday: "short", timeZone: "UTC" }).format(d);
  return (
    <div className="ev-date" aria-label={date}>
      <span className="ev-date-month">{locale === "ja" ? `${month}月` : month}</span>
      <span className="ev-date-day">{Number(date.slice(8, 10))}</span>
      <span className="ev-date-week">{weekday}</span>
    </div>
  );
}

export function EventCard({ event, today }: { event: BoardEvent; today: string }) {
  const locale = useLocale();
  const open = cfpIsOpen({ cfpDeadline: event.cfpDeadline, status: event.status === "recommended" ? "candidate" : event.status }, today);
  const fmt = formatLabel(event.format, locale);
  return (
    <Link className={`ev-card${event.myState !== "none" ? " ev-card-mine" : ""}`} href={event.href}>
      <DateBlock date={event.startsOn} locale={locale} />
      <div className="ev-card-body">
        <strong className="ev-card-title">{event.title}</strong>
        <span className="ev-card-meta">
          {event.location || fmt ? (
            <span>
              <BoardGlyph name={formatGlyph(event.format)} />
              {[event.location, fmt && fmt !== event.location ? fmt : ""].filter(Boolean).join(" · ")}
            </span>
          ) : null}
          {event.organizer ? <span className="ev-card-org">{event.organizer}</span> : null}
        </span>
        <span className="ev-card-chips">
          {event.status !== "published" ? <span className="ev-chip">{event.statusLabel}</span> : null}
          <CfpCountdown deadline={event.cfpDeadline} open={open} today={today} />
          <MyStateChip state={event.myState} />
          {event.hasCfpDraft ? <span className="ev-chip ev-cfp-draft"><BoardGlyph name="mic" />CFP</span> : null}
        </span>
      </div>
    </Link>
  );
}

export function EventBoard({ events, today }: { events: BoardEvent[]; today: string }) {
  const locale = useLocale();
  const m = eventMessages(locale);
  const [q, setQ] = useState("");
  const [month, setMonth] = useState("");
  const [format, setFormat] = useState("");
  const [cfpOpen, setCfpOpen] = useState(false);
  const [mine, setMine] = useState(false);

  const months = useMemo(() => [...new Set(events.map((e) => e.startsOn.slice(0, 7)).filter(Boolean))].sort(), [events]);
  const monthLabel = (value: string) => {
    const d = new Date(`${value}-01T00:00:00Z`);
    return new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en-US", { year: "numeric", month: "short", timeZone: "UTC" }).format(d);
  };

  const needle = q.trim().toLowerCase();
  const filtered = events.filter((event) => {
    if (needle && !`${event.title} ${event.location} ${event.organizer}`.toLowerCase().includes(needle)) return false;
    if (month && event.startsOn.slice(0, 7) !== month && !(event.endsOn && event.endsOn.slice(0, 7) === month)) return false;
    if (format === "online" && !(event.format === "online" || event.format === "hybrid")) return false;
    if (format === "onsite" && !(event.format === "onsite" || event.format === "hybrid")) return false;
    if (cfpOpen && !cfpIsOpen({ cfpDeadline: event.cfpDeadline, status: event.status }, today)) return false;
    if (mine && event.myState === "none" && !event.hasCfpDraft) return false;
    return true;
  });
  const past = (event: BoardEvent) => isPastEvent(event, today) || event.status === "archived" || event.status === "closed";
  const upcoming = filtered.filter((e) => !past(e)).sort((a, b) => (a.startsOn || "9999").localeCompare(b.startsOn || "9999"));
  const pastList = filtered.filter(past).sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  const active = Boolean(needle || month || format || cfpOpen || mine);

  return (
    <div className="ev-board">
      <div className="ev-filters" role="search">
        <label className="ev-search">
          <BoardGlyph name="search" />
          <span className="sr-only">{m.search}</span>
          <input type="search" value={q} placeholder={m.searchPlaceholder} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="ev-month">
          <BoardGlyph name="calendar" />
          <span className="sr-only">{m.month}</span>
          <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label={m.month}>
            <option value="">{m.allMonths}</option>
            {months.map((value) => (
              <option key={value} value={value}>{monthLabel(value)}</option>
            ))}
          </select>
        </label>
        <div className="ev-seg" role="group" aria-label={m.formatAll}>
          {[
            ["", m.formatAll, null],
            ["online", m.online, "online"],
            ["onsite", m.onsite, "pin"],
          ].map(([value, label, glyph]) => (
            <button key={value ?? ""} type="button" aria-pressed={format === value} onClick={() => setFormat(value ?? "")}>
              {glyph ? <BoardGlyph name={glyph as "online" | "pin"} /> : null}
              {label}
            </button>
          ))}
        </div>
        <div className="ev-toggles">
          <button type="button" className="ev-toggle" aria-pressed={cfpOpen} onClick={() => setCfpOpen((v) => !v)}>
            <BoardGlyph name="cfp" />
            {m.cfpOpenOnly}
          </button>
          <button type="button" className="ev-toggle" aria-pressed={mine} onClick={() => setMine((v) => !v)}>
            <BoardGlyph name="ticket" />
            {m.mineOnly}
          </button>
          {active ? (
            <button type="button" className="ev-clear" onClick={() => { setQ(""); setMonth(""); setFormat(""); setCfpOpen(false); setMine(false); }}>
              {m.clear}
            </button>
          ) : null}
        </div>
      </div>

      <section className="ev-section" aria-labelledby="ev-upcoming">
        <h2 id="ev-upcoming" className="ev-section-title">
          {m.upcoming}
          <span className="count">{upcoming.length}</span>
          <InfoTip text={m.countdownTip} />
        </h2>
        {upcoming.length === 0 ? <p className="muted">{m.empty}</p> : null}
        <div className="ev-list">
          {upcoming.map((event) => <EventCard key={event.id} event={event} today={today} />)}
        </div>
      </section>

      {pastList.length > 0 ? (
        <details className="ev-section ev-past" open={upcoming.length === 0 || Boolean(month)}>
          <summary className="ev-section-title">
            {m.pastEvents}
            <span className="count">{pastList.length}</span>
          </summary>
          <div className="ev-list">
            {pastList.map((event) => <EventCard key={event.id} event={event} today={today} />)}
          </div>
        </details>
      ) : null}
    </div>
  );
}

export { myEventState, formatGlyph };

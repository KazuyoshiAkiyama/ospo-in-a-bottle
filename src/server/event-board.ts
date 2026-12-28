// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { createApplication } from "./applications";
import { sql } from "./db";
import { AppError } from "./errors";
import { getEvent, type EventView } from "./events";
import { tokyoToday } from "./training";
import type { Actor } from "./types";
import { sanitizeDisplayName } from "./users";
import { hasRole } from "./workflow";
import { safeHttpUrl } from "../shared/safe-url";
import {
  cfpIsOpen,
  daysBetween,
  isPastEvent,
  myEventState,
  normalizeFormat,
  parseLimits,
  type CfpLimits,
  type EventFormat,
  type MyEventState,
} from "../shared/event-catalog";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MyApplicationRef = { id: string; type: string; status: string; title: string; updatedAt: string };

export type CatalogEvent = EventView & {
  format: EventFormat;
  cfpUrl: string;
  cfpLimits: CfpLimits;
  past: boolean;
  cfpOpen: boolean;
  cfpDaysLeft: number | null;
  myState: MyEventState;
  myApplications: MyApplicationRef[];
  cfpDraftId: string | null;
};

export type EventCatalogFilters = {
  q?: string;
  month?: string;
  format?: string;
  cfpOpen?: boolean;
  mine?: boolean;
  today?: string;
};

export type EventCatalog = {
  upcoming: CatalogEvent[];
  past: CatalogEvent[];
  months: string[];
  today: string;
};

type ExtraRow = { id: string; format: string; cfp_url: string; cfp_limits: string };

function isStaff(actor: Actor): boolean {
  return hasRole(actor, "ospo") || hasRole(actor, "admin");
}

async function extras(): Promise<Map<string, ExtraRow>> {
  const rows = await sql<ExtraRow>("select id, format, cfp_url, cfp_limits from events");
  return new Map(rows.map((row) => [row.id, row]));
}

async function myApplicationsByEvent(actor: Actor): Promise<Map<string, MyApplicationRef[]>> {
  const rows = await sql<{ id: string; event_id: string; type: string; status: string; title: string; updated_at: unknown }>(
    `select id, event_id, type, status, title, updated_at from applications
     where applicant_id = $1 and event_id is not null and type in ('event_attendance', 'event_talk', 'sponsorship')
     order by updated_at desc`,
    [actor.id],
  );
  const map = new Map<string, MyApplicationRef[]>();
  for (const row of rows) {
    const list = map.get(row.event_id) ?? [];
    list.push({ id: row.id, type: row.type, status: row.status, title: row.title, updatedAt: String(row.updated_at ?? "") });
    map.set(row.event_id, list);
  }
  return map;
}

async function myCfpDrafts(actor: Actor): Promise<Map<string, string>> {
  const rows = await sql<{ id: string; event_id: string }>("select id, event_id from cfp_drafts where user_id = $1", [actor.id]);
  return new Map(rows.map((row) => [row.event_id, row.id]));
}

function decorate(
  event: EventView,
  extra: ExtraRow | undefined,
  mine: MyApplicationRef[],
  cfpDraftId: string | null,
  today: string,
): CatalogEvent {
  const format = normalizeFormat(extra?.format, event.location);
  const cfpOpen = cfpIsOpen(event, today);
  return {
    ...event,
    format,
    cfpUrl: extra?.cfp_url ?? "",
    cfpLimits: parseLimits(extra?.cfp_limits ?? "{}"),
    past: isPastEvent(event, today) || event.status === "archived",
    cfpOpen,
    cfpDaysLeft: event.cfpDeadline ? daysBetween(today, event.cfpDeadline) : null,
    myState: myEventState(mine),
    myApplications: mine,
    cfpDraftId,
  };
}

function visibleTo(actor: Actor, event: EventView): boolean {
  return isStaff(actor) || event.status === "published" || event.recommendedBy === actor.id;
}

/** Events everyone can browse, upcoming first and past separately, with the viewer's own status. */
export async function listEventCatalog(actor: Actor, filters: EventCatalogFilters = {}): Promise<EventCatalog> {
  const today = filters.today ?? tokyoToday();
  const { listEvents } = await import("./events");
  const [events, extra, mine, drafts] = await Promise.all([listEvents(actor), extras(), myApplicationsByEvent(actor), myCfpDrafts(actor)]);
  const all = events
    .filter((event) => visibleTo(actor, event))
    .map((event) => decorate(event, extra.get(event.id), mine.get(event.id) ?? [], drafts.get(event.id) ?? null, today));
  const months = [...new Set(all.map((event) => event.startsOn.slice(0, 7)).filter(Boolean))].sort();
  const q = (filters.q ?? "").trim().toLowerCase();
  const month = /^\d{4}-\d{2}$/.test(filters.month ?? "") ? filters.month! : "";
  const format = filters.format === "online" || filters.format === "onsite" ? filters.format : "";
  const filtered = all.filter((event) => {
    if (q && !`${event.title} ${event.location} ${event.organizer}`.toLowerCase().includes(q)) return false;
    if (month && event.startsOn.slice(0, 7) !== month && !(event.endsOn && event.endsOn.slice(0, 7) === month)) return false;
    if (format === "online" && !(event.format === "online" || event.format === "hybrid")) return false;
    if (format === "onsite" && !(event.format === "onsite" || event.format === "hybrid")) return false;
    if (filters.cfpOpen && !event.cfpOpen) return false;
    if (filters.mine && event.myState === "none" && !event.cfpDraftId) return false;
    return true;
  });
  const upcoming = filtered
    .filter((event) => !event.past)
    .sort((a, b) => (a.startsOn || "9999").localeCompare(b.startsOn || "9999") || a.title.localeCompare(b.title));
  const past = filtered.filter((event) => event.past).sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  return { upcoming, past, months, today };
}

/** One event with catalog details and the viewer's own requests. */
export async function getEventCatalogEntry(actor: Actor, id: string): Promise<CatalogEvent> {
  const event = await getEvent(actor, id);
  const today = tokyoToday();
  const [extra, mine, drafts] = await Promise.all([extras(), myApplicationsByEvent(actor), myCfpDrafts(actor)]);
  return decorate(event, extra.get(event.id), mine.get(event.id) ?? [], drafts.get(event.id) ?? null, today);
}

export type OrganizerRow = {
  applicationId: string;
  applicantId: string;
  applicantName: string;
  department: string;
  type: string;
  status: string;
  talkTitle: string;
  updatedAt: string;
};

export type OrganizerView = {
  attendance: OrganizerRow[];
  talks: OrganizerRow[];
  sponsors: OrganizerRow[];
  cfpDrafts: { draftId: string; userId: string; name: string; title: string; result: string }[];
};

/** Applicants and speakers for one event. OSPO and admins only. */
export async function getEventOrganizerView(actor: Actor, eventId: string): Promise<OrganizerView> {
  if (!isStaff(actor)) throw new AppError("主催者ビューは OSPO と管理者だけが見られます", 403, "forbidden");
  await getEvent(actor, eventId);
  const rows = await sql<{
    id: string;
    applicant_id: string;
    name: string;
    department: string;
    type: string;
    status: string;
    data: unknown;
    updated_at: unknown;
  }>(
    `select a.id, a.applicant_id, u.name, u.department, a.type, a.status, v.data, a.updated_at
     from applications a
     join users u on u.id = a.applicant_id
     left join application_versions v on v.application_id = a.id and v.version_number = a.current_version
     where a.event_id = $1
     order by a.updated_at desc`,
    [eventId],
  );
  const toRow = (row: (typeof rows)[number]): OrganizerRow => {
    let data: Record<string, unknown> = {};
    try {
      data = typeof row.data === "string" ? (JSON.parse(row.data) as Record<string, unknown>) : ((row.data as Record<string, unknown>) ?? {});
    } catch {
      data = {};
    }
    return {
      applicationId: row.id,
      applicantId: row.applicant_id,
      applicantName: sanitizeDisplayName(row.name),
      department: row.department,
      type: row.type,
      status: row.status,
      talkTitle: typeof data.talkTitle === "string" ? data.talkTitle : "",
      updatedAt: String(row.updated_at ?? ""),
    };
  };
  const drafts = await sql<{ id: string; user_id: string; name: string; title: string; result: string }>(
    `select d.id, d.user_id, u.name, d.title, d.result from cfp_drafts d join users u on u.id = d.user_id
     where d.event_id = $1 order by d.updated_at desc`,
    [eventId],
  );
  return {
    attendance: rows.filter((row) => row.type === "event_attendance").map(toRow),
    talks: rows.filter((row) => row.type === "event_talk").map(toRow),
    sponsors: rows.filter((row) => row.type === "sponsorship").map(toRow),
    cfpDrafts: drafts.map((row) => ({ draftId: row.id, userId: row.user_id, name: sanitizeDisplayName(row.name), title: row.title, result: row.result })),
  };
}

export async function findOpenEventApplication(
  actor: Actor,
  eventId: string,
  type: "event_attendance" | "event_talk",
): Promise<string | null> {
  const rows = await sql<{ id: string }>(
    `select id from applications where applicant_id = $1 and event_id = $2 and type = $3 and status <> 'rejected'
     order by created_at desc limit 1`,
    [actor.id, eventId, type],
  );
  return rows[0]?.id ?? null;
}

async function createEventDraft(
  actor: Actor,
  eventId: string,
  type: "event_attendance" | "event_talk",
  data: Record<string, unknown>,
): Promise<{ id: string; existing: boolean }> {
  const event = await getEventCatalogEntry(actor, eventId);
  if (event.status !== "published") throw new AppError("登録済みのイベントだけ申請できます", 400, "validation");
  const existing = await findOpenEventApplication(actor, event.id, type);
  if (existing) return { id: existing, existing: true };
  const created = await createApplication({
    actor,
    type,
    fiscalYear: event.fiscalYear,
    eventId: event.id,
    submit: false,
    data: {
      title: event.title,
      eventName: event.title,
      eventUrl: event.url,
      startsOn: event.startsOn,
      ...data,
    },
  });
  return { id: created.id, existing: false };
}

/** One-tap attendance request: a draft with the event details already filled. Reuses an open request. */
export async function createAttendanceDraft(input: {
  actor: Actor;
  eventId: string;
  purpose?: string;
}): Promise<{ id: string; existing: boolean }> {
  return createEventDraft(input.actor, input.eventId, "event_attendance", {
    purpose: (input.purpose ?? "").trim().slice(0, 4000),
  });
}

/** One-tap talk request draft. Reuses an open talk request for the same event. */
export async function createTalkDraft(input: {
  actor: Actor;
  eventId: string;
  talkTitle?: string;
  abstract?: string;
}): Promise<{ id: string; existing: boolean }> {
  return createEventDraft(input.actor, input.eventId, "event_talk", {
    talkTitle: (input.talkTitle ?? "").trim().slice(0, 200),
    abstract: (input.abstract ?? "").trim().slice(0, 4000),
  });
}

/** OSPO sets how people attend, the CFP site and the per-event CFP limits. */
export async function updateEventCatalog(input: {
  actor: Actor;
  eventId: string;
  format?: string;
  cfpUrl?: string;
  cfpDeadline?: string;
  endsOn?: string;
  limits?: Partial<Record<keyof CfpLimits, unknown>>;
}): Promise<void> {
  if (!isStaff(input.actor)) throw new AppError("イベントを編集できるのは OSPO です", 403, "forbidden");
  if (!UUID_RE.test(input.eventId)) throw new AppError("イベントが見つかりません", 404, "not_found");
  const current = await getEventCatalogEntry(input.actor, input.eventId);
  const format = input.format === undefined ? current.format : normalizeFormat(input.format);
  if (input.format !== undefined && input.format !== "" && !format) throw new AppError("開催形式が不正です", 400, "validation");
  let cfpUrl = current.cfpUrl;
  if (input.cfpUrl !== undefined) {
    const text = input.cfpUrl.trim();
    if (text && !safeHttpUrl(text)) throw new AppError("URLを入力してください", 400, "validation");
    cfpUrl = text ? safeHttpUrl(text)! : "";
  }
  const date = (value: string | undefined, fallback: string) => {
    if (value === undefined) return fallback || null;
    const text = value.trim();
    if (!text) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new AppError("日付は YYYY-MM-DD です", 400, "validation");
    return text;
  };
  const limits = { ...current.cfpLimits };
  for (const key of ["title", "abstract", "bio"] as const) {
    const value = input.limits?.[key];
    if (value === undefined || value === "" || value === null) continue;
    const n = Number(value);
    if (!Number.isInteger(n) || n <= 0 || n > 20000) throw new AppError("文字数の上限が不正です", 400, "validation");
    limits[key] = n;
  }
  await sql(
    "update events set format = $2, cfp_url = $3, cfp_limits = $4, cfp_deadline = $5, ends_on = $6 where id = $1",
    [input.eventId, format, cfpUrl.slice(0, 300), JSON.stringify(limits), date(input.cfpDeadline, current.cfpDeadline), date(input.endsOn, current.endsOn)],
  );
}

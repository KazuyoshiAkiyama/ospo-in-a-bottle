// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { appendAudit } from "./audit";
import { createApplication } from "./applications";
import { asIso, sql, withTransaction, type Queryable } from "./db";
import { AppError } from "./errors";
import { currentFiscalYear } from "./fiscal";
import { tokyoToday } from "./training";
import { getSettings } from "./settings";
import type { Actor, AppType } from "./types";
import { actorOf, sanitizeDisplayName } from "./users";
import { safeHttpUrl } from "../shared/safe-url";
import { can, requireCapability } from "./authorize";
import { safeNotify } from "../plugins";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS_LABEL: Record<string, string> = {
  candidate: "候補",
  published: "登録済み",
  rejected: "不採用",
  archived: "終了",
};

export type EventView = {
  id: string;
  title: string;
  url: string;
  startsOn: string;
  endsOn: string;
  location: string;
  organizer: string;
  cfpDeadline: string;
  status: string;
  statusLabel: string;
  recommendedBy: string | null;
  recommendedByName: string;
  fiscalYear: number;
  createdAt: string;
};

type EventRow = {
  id: string;
  title: string;
  url: string;
  starts_on: unknown;
  ends_on: unknown;
  location: string;
  organizer: string;
  cfp_deadline: unknown;
  status: string;
  recommended_by: string | null;
  recommended_by_name: string | null;
  fiscal_year: number;
  created_at: unknown;
};

const SELECT = `select e.id, e.title, e.url, e.starts_on, e.ends_on, e.location, e.organizer, e.cfp_deadline,
  e.status, e.recommended_by, ru.name as recommended_by_name, e.fiscal_year, e.created_at
  from events e
  left join users ru on ru.id = e.recommended_by`;

function asDate(value: unknown): string {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function view(row: EventRow): EventView {
  return {
    id: row.id,
    title: row.title,
    url: row.url,
    startsOn: asDate(row.starts_on),
    endsOn: asDate(row.ends_on),
    location: row.location,
    organizer: row.organizer,
    cfpDeadline: asDate(row.cfp_deadline),
    status: row.status,
    statusLabel: STATUS_LABEL[row.status] ?? row.status,
    recommendedBy: row.recommended_by,
    recommendedByName: row.recommended_by_name ? sanitizeDisplayName(row.recommended_by_name) : "",
    fiscalYear: Number(row.fiscal_year),
    createdAt: asIso(row.created_at),
  };
}

function cleanUrl(value: string): string {
  const url = safeHttpUrl(value);
  if (!url) throw new AppError("URLを入力してください", 400, "validation");
  return url;
}

function optionalDate(value: string | undefined): string | null {
  const text = (value ?? "").trim();
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new AppError("日付は YYYY-MM-DD です", 400, "validation");
  return text;
}

function seesAllEvents(actor: Actor): boolean {
  return can(actor, "events.organizer.read") || can(actor, "events.manage");
}

export async function listEvents(actor: Actor): Promise<EventView[]> {
  if (seesAllEvents(actor)) {
    const rows = await sql<EventRow>(`${SELECT} order by e.created_at desc limit 200`);
    return rows.map(view);
  }
  if (!can(actor, "events.read")) return [];
  const rows = await sql<EventRow>(
    `${SELECT} where e.status = 'published' or e.recommended_by = $1 order by e.created_at desc limit 200`,
    [actor.id],
  );
  return rows.map(view);
}

export async function getEvent(actor: Actor, id: string): Promise<EventView> {
  if (!UUID_RE.test(id)) throw new AppError("イベントが見つかりません", 404, "not_found");
  const rows = await sql<EventRow>(`${SELECT} where e.id = $1`, [id]);
  const row = rows[0];
  if (!row) throw new AppError("イベントが見つかりません", 404, "not_found");
  const open = row.status === "published" || row.recommended_by === actor.id;
  if (!seesAllEvents(actor) && !(open && can(actor, "events.read"))) {
    throw new AppError("このイベントを見る権限がありません", 403, "forbidden");
  }
  return view(row);
}

export async function recommendEvent(input: {
  actor: Actor;
  title: string;
  url: string;
  startsOn?: string;
  endsOn?: string;
  location?: string;
  organizer?: string;
  cfpDeadline?: string;
}): Promise<{ id: string }> {
  requireCapability(input.actor, "events.recommend", "イベントの登録を申請する権限がありません");
  const title = input.title.trim();
  if (!title) throw new AppError("イベント名を入力してください", 400, "validation");
  const settings = await getSettings();
  const year = currentFiscalYear(new Date(), settings.fiscalYearStartMonth);
  const id = randomUUID();
  const published = can(input.actor, "events.manage");
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into events (
        id, title, url, starts_on, ends_on, location, organizer, cfp_deadline, status, recommended_by, reviewed_by, fiscal_year
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        id,
        title.slice(0, 120),
        cleanUrl(input.url),
        optionalDate(input.startsOn),
        optionalDate(input.endsOn),
        (input.location ?? "").trim().slice(0, 120),
        (input.organizer ?? "").trim().slice(0, 120),
        optionalDate(input.cfpDeadline),
        published ? "published" : "candidate",
        input.actor.id,
        published ? input.actor.id : null,
        year,
      ],
    );
    await appendAudit(tx, {
      entityType: "event",
      entityId: id,
      actorUserId: input.actor.id,
      viewerSub: input.actor.viewerSub,
      action: published ? "publish" : "recommend",
      toStatus: published ? "published" : "candidate",
    });
  });
  if (!published) {
    await safeNotify({
      capability: "events.manage",
      title: "イベント登録の申請",
      body: `${title.slice(0, 120)} の登録申請が届きました。`,
      href: `/events/${id}`,
    });
  }
  return { id };
}

async function changeEvent(
  tx: Queryable,
  input: { id: string; from: string[]; to: string; actor: Actor; action: string },
): Promise<void> {
  if (!UUID_RE.test(input.id)) throw new AppError("イベントが見つかりません", 404, "not_found");
  const marks = input.from.map((_, index) => `$${index + 3}`).join(", ");
  const updated = await tx.query<{ id: string }>(
    `update events set status = $2, reviewed_by = $1 where id = $${input.from.length + 3} and status in (${marks}) returning id`,
    [input.actor.id, input.to, ...input.from, input.id],
  );
  if (!updated[0]) throw new AppError("この状態では操作できません", 409, "invalid_transition");
  await appendAudit(tx, {
    entityType: "event",
    entityId: input.id,
    actorUserId: input.actor.id,
    viewerSub: input.actor.viewerSub,
    action: input.action,
    fromStatus: input.from[0],
    toStatus: input.to,
  });
}

export async function publishEvent(input: { actor: Actor; eventId: string }): Promise<void> {
  requireCapability(input.actor, "events.manage", "イベントを公開する権限がありません");
  await withTransaction((tx) => changeEvent(tx, { id: input.eventId, from: ["candidate"], to: "published", actor: input.actor, action: "publish" }));
}

export async function rejectEvent(input: { actor: Actor; eventId: string }): Promise<void> {
  requireCapability(input.actor, "events.manage", "イベントを不採用にする権限がありません");
  await withTransaction((tx) => changeEvent(tx, { id: input.eventId, from: ["candidate"], to: "rejected", actor: input.actor, action: "reject" }));
}

export async function archiveEvent(input: { actor: Actor; eventId: string }): Promise<void> {
  requireCapability(input.actor, "events.manage", "イベントを終了する権限がありません");
  await withTransaction((tx) => changeEvent(tx, { id: input.eventId, from: ["published"], to: "archived", actor: input.actor, action: "archive" }));
}

export async function applyToEvent(input: {
  actor: Actor;
  eventId: string;
  type: AppType;
  data?: Record<string, unknown>;
  submit?: boolean;
  fiscalYear?: number;
}): Promise<{ id: string }> {
  if (input.type !== "event_attendance" && input.type !== "event_talk" && input.type !== "sponsorship") {
    throw new AppError("申請種別が不正です", 400, "validation");
  }
  const event = await getEvent(input.actor, input.eventId);
  if (event.status !== "published") throw new AppError("登録済みのイベントだけ申請できます", 400, "validation");
  const extra = input.data ?? {};
  return createApplication({
    actor: input.actor,
    type: input.type,
    fiscalYear: input.fiscalYear ?? event.fiscalYear,
    eventId: event.id,
    submit: input.submit === true,
    data: {
      title: event.title,
      eventName: event.title,
      eventUrl: event.url,
      startsOn: event.startsOn,
      purpose: typeof extra.purpose === "string" ? extra.purpose : "",
      talkTitle: typeof extra.talkTitle === "string" ? extra.talkTitle : event.title,
      abstract: typeof extra.abstract === "string" ? extra.abstract : "",
      kind: extra.kind === "booth" ? "booth" : "sponsor",
      ...extra,
    },
  });
}

function shiftDays(days: number): string {
  const base = new Date(`${tokyoToday()}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

async function seedCatalogDetails(
  id: string,
  details: { format: string; cfpUrl?: string; cfpDeadline?: string; endsOn?: string; limits?: Record<string, number> },
): Promise<void> {
  await sql(
    "update events set format = $2, cfp_url = $3, cfp_deadline = coalesce($4, cfp_deadline), ends_on = coalesce($5, ends_on), cfp_limits = $6 where id = $1",
    [id, details.format, details.cfpUrl ?? "", details.cfpDeadline ?? null, details.endsOn ?? null, JSON.stringify(details.limits ?? {})],
  );
}

export async function seedDemoEvents(): Promise<void> {
  const existing = await sql<{ n: number }>("select count(*)::int as n from events");
  if (Number(existing[0]?.n ?? 0) > 0) return;
  const ospo = actorOf("sato");
  const created = await recommendEvent({
    actor: actorOf("tanaka"),
    title: "サンプル開発者会議 2026（架空）",
    url: "https://example.com/sample-devconf",
    startsOn: shiftDays(-40),
    location: "東京",
    organizer: "Example Foundation",
  });
  await publishEvent({ actor: ospo, eventId: created.id });
  await seedCatalogDetails(created.id, { format: "onsite", endsOn: shiftDays(-39) });
  await applyToEvent({
    actor: actorOf("tanaka"),
    eventId: created.id,
    type: "event_attendance",
    submit: true,
    data: { purpose: "登壇者の発表を聞き、社内の公開手順に活かします。" },
  });
  const showcase: {
    title: string;
    url: string;
    start: number;
    end?: number;
    location: string;
    organizer: string;
    format: string;
    cfp?: number;
    cfpUrl?: string;
    limits?: Record<string, number>;
    candidate?: boolean;
  }[] = [
    {
      title: "Example Open Source Summit（架空）",
      url: "https://example.com/example-oss-summit",
      start: 45,
      end: 46,
      location: "大阪",
      organizer: "Example Open Source Group",
      format: "hybrid",
      cfp: 12,
      cfpUrl: "https://example.com/example-oss-summit/cfp",
      limits: { title: 70, abstract: 1200, bio: 400 },
    },
    {
      title: "Sample Cloud Native Meetup（架空）",
      url: "https://example.com/sample-cn-meetup",
      start: 9,
      location: "オンライン",
      organizer: "Sample Community",
      format: "online",
      cfp: 3,
      cfpUrl: "https://example.com/sample-cn-meetup/cfp",
    },
    {
      title: "Fictional Docs Community Day（架空）",
      url: "https://example.com/fictional-docs-day",
      start: 80,
      location: "京都",
      organizer: "Fictional Docs Guild",
      format: "onsite",
      cfp: 30,
      cfpUrl: "https://example.com/fictional-docs-day/cfp",
    },
    {
      title: "Demo Security Conference（架空）",
      url: "https://example.com/demo-security-conf",
      start: 120,
      end: 121,
      location: "東京",
      organizer: "Demo Security Forum",
      format: "onsite",
    },
    {
      title: "Placeholder Frontend Fest（架空）",
      url: "https://example.com/placeholder-frontend-fest",
      start: 25,
      location: "福岡",
      organizer: "Placeholder Frontend Club",
      format: "hybrid",
      candidate: true,
    },
  ];
  for (const item of showcase) {
    const event = await recommendEvent({
      actor: item.candidate ? actorOf("tanaka") : ospo,
      title: item.title,
      url: item.url,
      startsOn: shiftDays(item.start),
      endsOn: item.end === undefined ? undefined : shiftDays(item.end),
      location: item.location,
      organizer: item.organizer,
      cfpDeadline: item.cfp === undefined ? undefined : shiftDays(item.cfp),
    });
    await seedCatalogDetails(event.id, {
      format: item.format,
      cfpUrl: item.cfpUrl,
      limits: item.limits,
    });
  }
}

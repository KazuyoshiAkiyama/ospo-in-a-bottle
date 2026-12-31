// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { appendAudit } from "./audit";
import { asIso, sql, withTransaction, type Queryable } from "./db";
import { AppError } from "./errors";
import { safeHttpUrl } from "../shared/safe-url";
import type { Actor, AppType, StoredSettings } from "./types";
import { DEMO_USERS, PORTAL_ADMIN_NAME, sanitizeDisplayName } from "./users";
import { can } from "./authorize";

export type TrainingState = "satisfied" | "missing" | "expired" | "exempt" | "not_required";

export type TrainingRecord = {
  id: string;
  userId: string;
  userName: string;
  courseId: string;
  completedOn: string;
  expiresOn: string;
  note: string;
  recordedByName: string;
  createdAt: string;
};

export function tokyoToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addMonths(isoDate: string, months: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) throw new AppError("日付が不正です", 400, "validation");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const cursor = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0)).getUTCDate();
  const clamped = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), Math.min(day, lastDay)));
  return clamped.toISOString().slice(0, 10);
}

export function canRecordTraining(actor: Actor): boolean {
  return can(actor, "training.manage");
}

export function trainingRequirement(input: {
  type: AppType;
  renewedFrom: string | null;
  completedContributions: number;
  settings: StoredSettings;
}): boolean {
  const education = input.settings.education;
  if (input.renewedFrom) return education.requiredRenewal;
  if (input.type === "publication") return education.requiredPublication;
  if (input.type === "contribution") {
    return input.completedContributions === 0 && education.requiredContributionFirst;
  }
  return false;
}

export function trainingInUse({ education }: StoredSettings): boolean {
  return education.requiredContributionFirst || education.requiredPublication || education.requiredRenewal || education.requiredQualification;
}

export function trainingBlockMessage(settings: StoredSettings, state: "missing" | "expired"): string {
  const guide = safeHttpUrl(settings.education.guideUrl) ?? "";
  const reason = state === "expired" ? "必須研修の受講期限が切れています。" : "必須研修の受講が必要です。";
  const hint = guide ? `案内: ${guide}` : "OSPO に受講記録の登録を依頼してください。";
  return `${reason}${hint}`;
}

export async function describeTraining(
  tx: Queryable,
  input: {
    userId: string;
    applicationId: string;
    type: AppType;
    renewedFrom: string | null;
    settings: StoredSettings;
    today?: string;
  },
): Promise<{ state: TrainingState; label: string; guideUrl: string }> {
  const today = input.today ?? tokyoToday();
  const completed = await completedContributionCount(tx, input.userId, input.applicationId);
  if (!trainingRequirement({ type: input.type, renewedFrom: input.renewedFrom, completedContributions: completed, settings: input.settings })) {
    return { state: "not_required", label: "対象外", guideUrl: "" };
  }
  if (await exemptByQualification(tx, input.userId, today)) {
    return { state: "exempt", label: "資格で免除", guideUrl: "" };
  }
  const record = await latestRecord(tx, input.userId, input.settings.education.courseId);
  if (!record) return { state: "missing", label: "未受講", guideUrl: safeHttpUrl(input.settings.education.guideUrl) ?? "" };
  if (record.expires_on < today) return { state: "expired", label: "期限切れ", guideUrl: safeHttpUrl(input.settings.education.guideUrl) ?? "" };
  return { state: "satisfied", label: "受講済み", guideUrl: "" };
}

export async function assertCourseRecord(tx: Queryable, userId: string, settings: StoredSettings): Promise<{ expiresOn: string | null }> {
  if (!settings.education.requiredQualification) return { expiresOn: null };
  const today = tokyoToday();
  const record = await latestRecord(tx, userId, settings.education.courseId);
  if (!record) {
    throw new AppError(trainingBlockMessage(settings, "missing"), 400, "training_required", { guideUrl: safeHttpUrl(settings.education.guideUrl) ?? "" });
  }
  if (record.expires_on < today) {
    throw new AppError(trainingBlockMessage(settings, "expired"), 400, "training_required", { guideUrl: safeHttpUrl(settings.education.guideUrl) ?? "" });
  }
  return { expiresOn: record.expires_on };
}

export async function assertTrainingAllowsSubmit(
  tx: Queryable,
  input: {
    userId: string;
    applicationId: string;
    type: AppType;
    renewedFrom: string | null;
    settings: StoredSettings;
  },
): Promise<void> {
  const described = await describeTraining(tx, input);
  if (described.state === "missing" || described.state === "expired") {
    throw new AppError(trainingBlockMessage(input.settings, described.state), 400, "training_required", {
      guideUrl: described.guideUrl,
    });
  }
}

export async function listTraining(actor: Actor): Promise<TrainingRecord[]> {
  const params: unknown[] = [];
  let where = "";
  if (!canRecordTraining(actor)) {
    if (!can(actor, "training.read.own")) return [];
    params.push(actor.id);
    where = "where t.user_id = $1";
  }
  const rows = await sql<Record<string, unknown>>(
    `select t.id, t.user_id, u.name as user_name, t.course_id, t.completed_on::text as completed_on,
            t.expires_on::text as expires_on, t.note, r.name as recorded_by_name, t.created_at
     from training_records t
     join users u on u.id = t.user_id
     join users r on r.id = t.recorded_by
     ${where}
     order by t.expires_on desc, u.name`,
    params,
  );
  return rows.map((row) => ({
    id: String(row.id),
    userId: String(row.user_id),
    userName: sanitizeDisplayName(String(row.user_name)),
    courseId: String(row.course_id),
    completedOn: String(row.completed_on),
    expiresOn: String(row.expires_on),
    note: String(row.note ?? ""),
    recordedByName: sanitizeDisplayName(String(row.recorded_by_name)),
    createdAt: asIso(row.created_at),
  }));
}

export async function recordTraining(input: {
  actor: Actor;
  userIds: string[];
  courseId?: string;
  completedOn: string;
  note?: string;
}): Promise<{ ids: string[] }> {
  assertRecorder(input.actor);
  const settings = await (await import("./settings")).getSettings();
  const courseId = (input.courseId ?? settings.education.courseId).trim();
  if (!courseId) throw new AppError("コースが不正です", 400, "validation");
  const completedOn = input.completedOn.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(completedOn)) throw new AppError("受講日が不正です", 400, "validation");
  const ids = [...new Set(input.userIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0 || ids.length > 30) throw new AppError("利用者を1人から30人まで選んでください", 400, "validation");
  const note = (input.note ?? "").trim();
  if (note.length > 500) throw new AppError("メモが長すぎます", 400, "validation");
  const expiresOn = addMonths(completedOn, settings.education.validityMonths);
  const created = await withTransaction(async (tx) => {
    const marks = ids.map((_, index) => `$${index + 1}`).join(", ");
    const found = await tx.query<{ id: string }>(
      `select id from users where id in (${marks}) and active = true`,
      ids,
    );
    if (found.length !== ids.length) throw new AppError("利用者が見つかりません", 400, "validation");
    const written: string[] = [];
    for (const userId of ids) {
      const id = randomUUID();
      await tx.query(
        `insert into training_records (id, user_id, course_id, completed_on, expires_on, recorded_by, note)
         values ($1,$2,$3,$4,$5,$6,$7)`,
        [id, userId, courseId, completedOn, expiresOn, input.actor.id, note],
      );
      await appendAudit(tx, {
        entityType: "training_record",
        entityId: id,
        actorUserId: input.actor.id,
        viewerSub: input.actor.viewerSub,
        action: "training_record",
        payload: { userId, courseId, completedOn, expiresOn },
      });
      written.push(id);
    }
    return written;
  });
  return { ids: created };
}

export async function updateTraining(input: {
  actor: Actor;
  id: string;
  completedOn: string;
  note?: string;
}): Promise<void> {
  assertRecorder(input.actor);
  const settings = await (await import("./settings")).getSettings();
  const completedOn = input.completedOn.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(completedOn)) throw new AppError("受講日が不正です", 400, "validation");
  const note = (input.note ?? "").trim();
  if (note.length > 500) throw new AppError("メモが長すぎます", 400, "validation");
  const expiresOn = addMonths(completedOn, settings.education.validityMonths);
  await withTransaction(async (tx) => {
    const rows = await tx.query<{ id: string }>("select id from training_records where id = $1", [input.id]);
    if (!rows[0]) throw new AppError("受講記録が見つかりません", 404, "not_found");
    await tx.query(
      `update training_records set completed_on = $1, expires_on = $2, note = $3, recorded_by = $4 where id = $5`,
      [completedOn, expiresOn, note, input.actor.id, input.id],
    );
    await appendAudit(tx, {
      entityType: "training_record",
      entityId: input.id,
      actorUserId: input.actor.id,
      viewerSub: input.actor.viewerSub,
      action: "training_record_update",
      payload: { completedOn, expiresOn },
    });
  });
}

export type TrainingRosterStatus = "missing" | "satisfied" | "expired";

export type TrainingRosterRow = {
  id: string;
  name: string;
  email: string;
  department: string;
  status: TrainingRosterStatus;
  recordId: string | null;
  completedOn: string | null;
  expiresOn: string | null;
};

export type TrainingRosterQuery = {
  q?: string;
  status?: string;
  department?: string;
  page?: number;
  pageSize?: number;
};

export type TrainingRoster = {
  rows: TrainingRosterRow[];
  total: number;
  page: number;
  pageSize: number;
  departments: string[];
  summary: { targeted: number; completed: number; incomplete: number; expired: number; rate: number };
};

const ROSTER_PAGE_SIZE = 25;

export async function listTrainingRoster(actor: Actor, query: TrainingRosterQuery = {}): Promise<TrainingRoster> {
  if (!canRecordTraining(actor)) throw new AppError("受講記録を見る権限がありません", 403, "forbidden");
  const settings = await (await import("./settings")).getSettings();
  const today = tokyoToday();
  const people = await rosterPeople(settings.education.courseId, today);
  const summary = summarizeRoster(people);
  const departments = [...new Set(people.map((person) => person.department).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ja"));
  const filtered = filterRoster(people, query);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? ROSTER_PAGE_SIZE));
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(pageCount, Math.max(1, query.page ?? 1));
  const start = (page - 1) * pageSize;
  return {
    rows: filtered.slice(start, start + pageSize),
    total: filtered.length,
    page,
    pageSize,
    departments,
    summary,
  };
}

export async function exportTrainingRoster(actor: Actor, query: TrainingRosterQuery = {}): Promise<string> {
  if (!canRecordTraining(actor)) throw new AppError("受講記録を見る権限がありません", 403, "forbidden");
  const settings = await (await import("./settings")).getSettings();
  const people = filterRoster(await rosterPeople(settings.education.courseId, tokyoToday()), query);
  const header = ["name", "email", "department", "status", "completed_on", "expires_on"];
  const lines = [header.join(",")];
  for (const row of people) {
    lines.push([row.name, row.email, row.department, row.status, row.completedOn ?? "", row.expiresOn ?? ""].map(csvCell).join(","));
  }
  return `${lines.join("\n")}\n`;
}

export function sampleTrainingCsv(): string {
  return "email,completed_on,note\ntanaka@example.com,2026-04-01,\n";
}

export async function importTrainingCsv(input: { actor: Actor; bytes: Uint8Array }): Promise<{ count: number }> {
  assertRecorder(input.actor);
  const text = new TextDecoder("utf-8").decode(input.bytes).replace(/^\uFEFF/, "");
  const rows = parseCsv(text);
  if (rows.length < 2) throw new AppError("CSVに受講記録がありません", 400, "validation");
  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const emailAt = headerIndex(header, ["email", "メール", "メールアドレス"]);
  const dateAt = headerIndex(header, ["completed_on", "受講日"]);
  const noteAt = headerIndex(header, ["note", "メモ"]);
  if (emailAt < 0 || dateAt < 0) throw new AppError("CSVの列は email と completed_on です", 400, "validation");
  const entries = rows.slice(1).filter((row) => row.some((cell) => cell.trim() !== ""));
  if (entries.length === 0 || entries.length > 2000) throw new AppError("CSVは1行から2000行までです", 400, "validation");
  const settings = await (await import("./settings")).getSettings();
  const prepared: { userId: string; completedOn: string; note: string; expiresOn: string }[] = [];
  for (const [index, row] of entries.entries()) {
    const email = (row[emailAt] ?? "").trim();
    const completedOn = (row[dateAt] ?? "").trim();
    const note = noteAt >= 0 ? (row[noteAt] ?? "").trim() : "";
    if (!email || !/^\d{4}-\d{2}-\d{2}$/.test(completedOn)) {
      throw new AppError(`${index + 2}行目のメールまたは受講日が不正です`, 400, "validation");
    }
    if (note.length > 500) throw new AppError(`${index + 2}行目のメモが長すぎます`, 400, "validation");
    const users = await sql<{ id: string }>("select id from users where lower(email) = lower($1) and active = true", [email]);
    if (!users[0]) throw new AppError(`${index + 2}行目の利用者が見つかりません`, 400, "validation");
    prepared.push({
      userId: users[0].id,
      completedOn,
      note,
      expiresOn: addMonths(completedOn, settings.education.validityMonths),
    });
  }
  await withTransaction(async (tx) => {
    for (const entry of prepared) {
      const id = randomUUID();
      await tx.query(
        `insert into training_records (id, user_id, course_id, completed_on, expires_on, recorded_by, note)
         values ($1,$2,$3,$4,$5,$6,$7)`,
        [id, entry.userId, settings.education.courseId, entry.completedOn, entry.expiresOn, input.actor.id, entry.note],
      );
      await appendAudit(tx, {
        entityType: "training_record",
        entityId: id,
        actorUserId: input.actor.id,
        viewerSub: input.actor.viewerSub,
        action: "training_record",
        payload: { userId: entry.userId, courseId: settings.education.courseId, completedOn: entry.completedOn, expiresOn: entry.expiresOn },
      });
    }
  });
  return { count: prepared.length };
}

async function rosterPeople(courseId: string, today: string): Promise<TrainingRosterRow[]> {
  const rows = await sql<{
    id: string;
    name: string;
    email: string;
    department: string;
    record_id: string | null;
    completed_on: string | null;
    expires_on: string | null;
  }>(
    `select u.id, u.name, u.email, u.department,
            latest.id as record_id, latest.completed_on::text as completed_on, latest.expires_on::text as expires_on
     from users u
     left join training_records latest on latest.id = (
       select t.id from training_records t
       where t.user_id = u.id and t.course_id = $1
       order by t.expires_on desc, t.created_at desc
       limit 1
     )
     where u.active = true
       and u.name <> $2
       and position('マフマフ' in u.name) = 0
     order by u.name`,
    [courseId, PORTAL_ADMIN_NAME],
  );
  return rows.map((row) => {
    const expiresOn = row.expires_on ? String(row.expires_on).slice(0, 10) : null;
    const status: TrainingRosterStatus = !expiresOn ? "missing" : expiresOn < today ? "expired" : "satisfied";
    return {
      id: row.id,
      name: sanitizeDisplayName(row.name),
      email: row.email,
      department: row.department,
      status,
      recordId: row.record_id,
      completedOn: row.completed_on ? String(row.completed_on).slice(0, 10) : null,
      expiresOn,
    };
  });
}

function summarizeRoster(people: TrainingRosterRow[]): TrainingRoster["summary"] {
  const completed = people.filter((person) => person.status === "satisfied").length;
  const incomplete = people.filter((person) => person.status === "missing").length;
  const expired = people.filter((person) => person.status === "expired").length;
  const targeted = people.length;
  return {
    targeted,
    completed,
    incomplete,
    expired,
    rate: targeted === 0 ? 0 : Math.round((completed / targeted) * 100),
  };
}

function filterRoster(people: TrainingRosterRow[], query: TrainingRosterQuery): TrainingRosterRow[] {
  const q = (query.q ?? "").trim().toLowerCase();
  const status = query.status === "missing" || query.status === "satisfied" || query.status === "expired" ? query.status : "";
  const department = (query.department ?? "").trim();
  return people.filter((person) => {
    if (status && person.status !== status) return false;
    if (department && person.department !== department) return false;
    if (!q) return true;
    return [person.name, person.email, person.department].some((value) => value.toLowerCase().includes(q));
  });
}

function headerIndex(header: string[], names: string[]): number {
  return header.findIndex((cell) => names.includes(cell));
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell || row.length > 0) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

export async function seedDemoTraining(): Promise<void> {
  const { getSettings } = await import("./settings");
  const settings = await getSettings();
  const today = tokyoToday();
  const expiresOn = addMonths(today, settings.education.validityMonths);
  for (const user of Object.values(DEMO_USERS)) {
    await sql(
      `insert into training_records (id, user_id, course_id, completed_on, expires_on, recorded_by, note)
       select $1, $2, $3, $4::date, $5::date, $6, 'デモ'
       where not exists (
         select 1 from training_records where user_id = $2 and course_id = $3 and expires_on >= $4::date
       )`,
      [randomUUID(), user.id, settings.education.courseId, today, expiresOn, DEMO_USERS.sato.id],
    );
  }
}

function assertRecorder(actor: Actor): void {
  if (actor.stage === "preview") {
    throw new AppError("プレビューでは変更できません。公開された画面で操作してください。", 403, "preview_readonly");
  }
  if (!canRecordTraining(actor)) throw new AppError("受講記録を登録する権限がありません", 403, "forbidden");
}

async function completedContributionCount(tx: Queryable, userId: string, exceptId: string): Promise<number> {
  const rows = await tx.query<{ n: number }>(
    `select count(*)::int as n from applications
     where applicant_id = $1 and type = 'contribution' and status = 'completed' and id <> $2`,
    [userId, exceptId],
  );
  return Number(rows[0]?.n ?? 0);
}

async function latestRecord(tx: Queryable, userId: string, courseId: string): Promise<{ expires_on: string } | null> {
  const rows = await tx.query<{ expires_on: string }>(
    `select expires_on::text as expires_on
     from training_records
     where user_id = $1 and course_id = $2
     order by expires_on desc
     limit 1`,
    [userId, courseId],
  );
  const row = rows[0];
  if (!row) return null;
  return { expires_on: asDate(row.expires_on) };
}

function asDate(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

async function exemptByQualification(tx: Queryable, userId: string, today: string): Promise<boolean> {
  const found = await tx.query<{ name: string }>("select name from sqlite_master where type = 'table' and name = 'qualifications'");
  if (!found[0]?.name) return false;
  const rows = await tx.query<{ n: number }>(
    `select 1 as n from qualifications
     where developer_id = $1 and status = 'qualified' and expires_at::date >= $2::date
     limit 1`,
    [userId, today],
  );
  return rows.length > 0;
}

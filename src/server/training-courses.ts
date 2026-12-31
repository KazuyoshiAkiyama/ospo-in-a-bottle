// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { safeHttpUrl } from "../shared/safe-url";
import { COURSE_KINDS, COURSE_STATUSES, selfReportOpen, type CourseInput, type CourseKind, type CourseSession, type CourseState, type CourseStatus, type CourseView } from "../shared/training";
import { safeNotify } from "../plugins";
import { appendAudit } from "./audit";
import { can } from "./authorize";
import { initialCourse } from "./config";
import { sql, withTransaction, type Queryable } from "./db";
import { AppError } from "./errors";
import { suspendQualifications } from "./qualification-status";
import { getSettings } from "./settings";
import { insertRecord, tokyoToday, trainingInUse } from "./training";
import { filesOf } from "./training-files";
import type { Actor } from "./types";

type Content = { title: string; summary: string; url: string; body: string; files: string[] };
type CourseRow = { id: string; code: string; kind: CourseKind; required: number; validity_months: number; status: CourseStatus; version: number; content: Content };

const db: Queryable = { query: sql };
const COURSES = "select c.*, v.content from training_courses c join training_course_versions v on v.course_id = c.id and v.version = c.version";

function assertManager(actor: Actor): void {
  if (!can(actor, "training.manage")) throw new AppError("研修を管理する権限がありません", 403, "forbidden");
}

export async function ensureCourses(): Promise<void> {
  const settings = await getSettings();
  await withTransaction(async (tx) => {
    if ((await tx.query("select 1 from training_courses limit 1"))[0]) return;
    const stored = (await tx.query<{ education: Record<string, unknown> | null }>("select json_extract(extra, '$.education') as education from settings where id = 1"))[0]?.education;
    const first = initialCourse(stored);
    const codes = (await tx.query<{ course_id: string }>("select distinct 'id:' || course_id as course_id from training_records")).map((row) => row.course_id.slice(3));
    const add = async (code: string, status: CourseStatus, url: string) => {
      const id = randomUUID();
      await tx.query("insert into training_courses (id, code, kind, required, validity_months, status) values ($1, $2, $3, $4, $5, $6)", [
        id, code, url ? "link" : "content", code === first.code ? 1 : 0, first.validityMonths, status,
      ]);
      await tx.query("insert into training_course_versions (course_id, version, content) values ($1, 1, $2)", [id, JSON.stringify({ title: code, summary: "", url, body: "", files: [] } satisfies Content)]);
    };
    await add(first.code, first.url || codes.length > 0 || trainingInUse(settings) ? "published" : "draft", first.url);
    for (const code of codes) if (code !== first.code) await add(code, "archived", "");
  });
}

export async function listCourses(actor: Actor): Promise<CourseView[]> {
  const rows = await sql<CourseRow>(`${COURSES} where $1 or c.status = 'published' order by c.status = 'archived', c.required desc, c.created_at, c.code`, [can(actor, "training.manage")]);
  return Promise.all(rows.map((row) => toView(actor, row)));
}

export async function getCourse(actor: Actor, id: string): Promise<CourseView> {
  const row = (await sql<CourseRow>(`${COURSES} where c.id = $1 and ($2 or c.status = 'published')`, [id, can(actor, "training.manage")]))[0];
  if (!row) throw new AppError("研修が見つかりません", 404, "not_found");
  return toView(actor, row);
}

async function toView(actor: Actor, row: CourseRow): Promise<CourseView> {
  const latest = (await expiries(db, [actor.id], [row.code])).get(actor.id)?.get(row.code) ?? null;
  return {
    id: row.id,
    code: row.code,
    kind: row.kind,
    required: Boolean(row.required),
    validityMonths: Number(row.validity_months),
    status: row.status,
    version: Number(row.version),
    title: row.content.title,
    summary: row.content.summary,
    url: row.content.url,
    body: row.content.body,
    files: await filesOf(row.content.files),
    sessions: row.kind === "in_person" ? await sessionsOf(row.id, actor.id) : [],
    state: stateOf(latest, tokyoToday()),
    expiresOn: latest,
  };
}

async function sessionsOf(courseId: string, userId: string): Promise<CourseSession[]> {
  const rows = await sql<{ id: string; starts_at: string; ends_at: string; place: string; capacity: number; cancelled_at: string | null; taken: number; mine: number }>(
    `select s.*,
            (select count(*) from training_signups g where g.session_id = s.id and g.cancelled_at is null) as taken,
            exists (select 1 from training_signups g where g.session_id = s.id and g.user_id = $2 and g.cancelled_at is null) as mine
     from training_sessions s where s.course_id = $1 order by s.starts_at`,
    [courseId, userId],
  );
  return rows.map((row) => ({
    id: row.id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    place: row.place,
    capacity: Number(row.capacity),
    taken: Number(row.taken),
    cancelled: Boolean(row.cancelled_at),
    signedUp: Boolean(row.mine),
  }));
}

export type TrainingStanding = { state: CourseState; expiresOn: string | null; lacking: { id: string; code: string; title: string }[] };

export async function requiredStanding(tx: Queryable, userIds: string[], today = tokyoToday()): Promise<Map<string, TrainingStanding> | null> {
  const courses = await tx.query<CourseRow>(`${COURSES} where c.status = 'published' and c.required = 1 order by c.created_at`);
  if (courses.length === 0) return null;
  const all = await expiries(tx, userIds, courses.map((course) => course.code));
  return new Map(
    userIds.map((userId) => {
      const held = courses.map((course) => ({ course, expiresOn: all.get(userId)?.get(course.code) ?? null }));
      const states = held.map((item) => stateOf(item.expiresOn, today));
      return [
        userId,
        {
          state: states.includes("missing") ? "missing" : states.includes("expired") ? "expired" : "satisfied",
          expiresOn: states.includes("missing") ? null : held.map((item) => item.expiresOn ?? "").sort()[0],
          lacking: held.filter((_, index) => states[index] !== "satisfied").map(({ course }) => ({ id: course.id, code: course.code, title: course.content.title })),
        },
      ];
    }),
  );
}

async function expiries(tx: Queryable, userIds: string[], codes: string[]): Promise<Map<string, Map<string, string>>> {
  const rows = await tx.query<{ user_id: string; course_id: string; expires_on: string }>(
    `select user_id, course_id, max(expires_on) as expires_on from training_records
     where revoked_at is null and user_id in (select value from json_each($1)) and course_id in (select value from json_each($2))
     group by user_id, course_id`,
    [userIds, codes],
  );
  const map = new Map<string, Map<string, string>>();
  for (const row of rows) {
    if (!map.has(row.user_id)) map.set(row.user_id, new Map());
    map.get(row.user_id)!.set(row.course_id, String(row.expires_on).slice(0, 10));
  }
  return map;
}

function stateOf(expiresOn: string | null, today: string): CourseState {
  return !expiresOn ? "missing" : expiresOn < today ? "expired" : "satisfied";
}

function checkInput(input: CourseInput): Content {
  const title = input.title.trim();
  if (!title || title.length > 200) throw new AppError("研修の名前を200文字以内で入力してください", 400, "validation");
  if (!COURSE_KINDS.includes(input.kind) || !COURSE_STATUSES.includes(input.status)) throw new AppError("研修の形態または状態が不正です", 400, "validation");
  if (!Number.isInteger(input.validityMonths) || input.validityMonths < 1 || input.validityMonths > 120) throw new AppError("研修の有効月数は1から120です", 400, "validation");
  const url = input.url.trim();
  if (url && !safeHttpUrl(url)) throw new AppError("リンクは http または https だけです", 400, "validation");
  if (input.kind === "link" && !url) throw new AppError("外部リンクのURLを入力してください", 400, "validation");
  if (input.summary.length > 1000 || input.body.length > 200_000) throw new AppError("文章が長すぎます", 400, "validation");
  if (input.kind === "content" && input.status === "published" && !url && !input.body.trim() && input.files.length === 0) {
    throw new AppError("公開する前に、文章、ファイル、リンクのどれかを登録してください", 400, "validation");
  }
  return { title, summary: input.summary.trim(), url, body: input.body, files: [...new Set(input.files)] };
}

export async function saveCourse(actor: Actor, input: CourseInput, target: { id: string; version: number } | null, confirmed: boolean): Promise<{ id: string }> {
  assertManager(actor);
  const content = checkInput(input);
  if ((await filesOf(content.files)).length !== content.files.length) throw new AppError("ファイルが見つかりません", 400, "validation");
  const gated = trainingInUse(await getSettings());
  const id = target?.id ?? randomUUID();
  return withTransaction(async (tx) => {
    const before = target ? (await tx.query<CourseRow>(`${COURSES} where c.id = $1`, [id]))[0] : null;
    if (target && !before) throw new AppError("研修が見つかりません", 404, "not_found");
    if (before && before.version !== target!.version) throw new AppError("ほかの人が先に保存しました。再読み込みしてください", 409, "conflict");
    const code = before?.code ?? input.code.trim();
    if (!before) {
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(code)) throw new AppError("コースIDは半角の英数字、ピリオド、ハイフン、下線で入力してください", 400, "validation");
      if ((await tx.query("select 1 from training_courses where code = $1", [code]))[0]) throw new AppError("同じコースIDの研修があります", 409, "validation");
    }
    if (before?.kind === "in_person" && input.kind !== "in_person" && (await tx.query("select 1 from training_sessions where course_id = $1", [id]))[0]) {
      throw new AppError("開催日を登録した研修は、形態を変えられません", 409, "validation");
    }
    const was = Boolean(before?.required) && before?.status === "published";
    const will = input.required && input.status === "published";
    if (gated && was !== will && !confirmed) await askFirst(tx, code, will);
    const version = (before?.version ?? 0) + 1;
    if (before) {
      await tx.query("update training_courses set kind = $2, required = $3, validity_months = $4, status = $5, version = $6 where id = $1", [id, input.kind, input.required ? 1 : 0, input.validityMonths, input.status, version]);
    } else {
      await tx.query("insert into training_courses (id, code, kind, required, validity_months, status) values ($1, $2, $3, $4, $5, $6)", [id, code, input.kind, input.required ? 1 : 0, input.validityMonths, input.status]);
    }
    await tx.query("insert into training_course_versions (course_id, version, content, saved_by) values ($1, $2, $3, $4)", [id, version, JSON.stringify(content), actor.id]);
    await appendAudit(tx, {
      entityType: "training_course",
      entityId: id,
      actorUserId: actor.id,
      action: before ? "training_course_update" : "training_course_create",
      payload: { code, version, kind: input.kind, required: input.required, status: input.status, validityMonths: input.validityMonths, title: content.title },
    });
    return { id };
  });
}

async function askFirst(tx: Queryable, code: string, adding: boolean): Promise<void> {
  if (adding) {
    const rows = await tx.query<{ n: number }>(
      `select count(*) as n from users u where u.active = true and not exists (
         select 1 from training_records r where r.user_id = u.id and r.course_id = $1 and r.revoked_at is null and r.expires_on >= $2)`,
      [code, tokyoToday()],
    );
    const count = Number(rows[0]?.n ?? 0);
    if (count > 0) throw new AppError(`この研修を必須にすると、受講していない${count}人が、研修を求める申請を提出できなくなります`, 409, "confirm");
    return;
  }
  const others = await tx.query("select 1 from training_courses where status = 'published' and required = 1 and code <> $1 limit 1", [code]);
  if (!others[0]) throw new AppError("必須の研修がなくなり、申請の前の受講の確認が行われなくなります", 409, "confirm");
}

export async function assertRequiredCourse(): Promise<void> {
  if (!(await requiredStanding(db, []))) throw new AppError("先に、必須の研修を1つ公開してください", 400, "settings");
}

export async function reportCompletion(actor: Actor, id: string): Promise<{ recordId: string }> {
  if (!can(actor, "training.report.own")) throw new AppError("受講の完了を申告する権限がありません", 403, "forbidden");
  const course = await getCourse(actor, id);
  if (course.status !== "published") throw new AppError("公開していない研修は申告できません", 409, "validation");
  if (!selfReportOpen(course)) throw new AppError("申し込んだ回の開始後に申告できます", 409, "validation");
  const now = new Date().toISOString();
  const session = course.sessions.filter((item) => item.signedUp && !item.cancelled && item.startsAt <= now).at(-1);
  return withTransaction(async (tx) => {
    const blocked = await tx.query(
      `select 1 from training_records r where r.user_id = $1 and r.course_id = $2 and r.revoked_at is not null and not exists (
         select 1 from training_records later
         where later.user_id = r.user_id and later.course_id = r.course_id and later.revoked_at is null and later.confirmed_at >= r.revoked_at) limit 1`,
      [actor.id, course.code],
    );
    if (blocked[0]) throw new AppError("受講記録が取り消されています。OSPO に連絡してください", 409, "revoked");
    const recordId = await insertRecord(tx, {
      actor,
      userId: actor.id,
      course: { code: course.code, validityMonths: course.validityMonths, version: course.version },
      completedOn: session ? tokyoToday(new Date(session.startsAt)) : tokyoToday(),
      source: "self",
      sessionId: session?.id ?? null,
      note: "",
    });
    return { recordId };
  });
}

export async function saveSession(actor: Actor, courseId: string, input: { startsAt: string; endsAt: string; place: string; capacity: number }): Promise<{ id: string }> {
  assertManager(actor);
  const course = await getCourse(actor, courseId);
  if (course.kind !== "in_person") throw new AppError("開催日は対面研修にだけ登録できます", 400, "validation");
  const [startsAt, endsAt] = [tokyoTime(input.startsAt), tokyoTime(input.endsAt)];
  const place = input.place.trim();
  if (endsAt <= startsAt) throw new AppError("終了は開始より後にしてください", 400, "validation");
  if (!place || place.length > 200) throw new AppError("場所を200文字以内で入力してください", 400, "validation");
  if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 10000) throw new AppError("定員は1から10000です", 400, "validation");
  const id = randomUUID();
  await withTransaction(async (tx) => {
    await tx.query("insert into training_sessions (id, course_id, starts_at, ends_at, place, capacity) values ($1, $2, $3, $4, $5, $6)", [id, courseId, startsAt, endsAt, place, input.capacity]);
    await appendAudit(tx, { entityType: "training_session", entityId: id, actorUserId: actor.id, action: "training_session_create", payload: { courseId, startsAt, endsAt, place, capacity: input.capacity } });
  });
  return { id };
}

function tokyoTime(value: string): string {
  const time = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? new Date(`${value}:00+09:00`) : new Date(Number.NaN);
  if (Number.isNaN(time.getTime())) throw new AppError("日時が不正です", 400, "validation");
  return time.toISOString();
}

export async function cancelSession(actor: Actor, id: string): Promise<void> {
  assertManager(actor);
  await withTransaction(async (tx) => {
    const done = await tx.query("update training_sessions set cancelled_at = $2 where id = $1 and cancelled_at is null returning id", [id, new Date().toISOString()]);
    if (!done[0]) throw new AppError("開催日が見つかりません", 404, "not_found");
    await appendAudit(tx, { entityType: "training_session", entityId: id, actorUserId: actor.id, action: "training_session_cancel", payload: {} });
  });
}

export async function signUp(actor: Actor, id: string, joining: boolean): Promise<void> {
  if (!can(actor, "training.report.own")) throw new AppError("研修に申し込む権限がありません", 403, "forbidden");
  const now = new Date().toISOString();
  await withTransaction(async (tx) => {
    const session = (
      await tx.query<{ capacity: number; taken: number }>(
        `select s.capacity, (select count(*) from training_signups g where g.session_id = s.id and g.cancelled_at is null and g.user_id <> $2) as taken
         from training_sessions s join training_courses c on c.id = s.course_id
         where s.id = $1 and s.cancelled_at is null and s.starts_at > $3 and c.status = 'published'`,
        [id, actor.id, now],
      )
    )[0];
    if (!session) throw new AppError("この回は、申し込みの受け付けを終えています", 409, "validation");
    if (joining && Number(session.taken) >= Number(session.capacity)) throw new AppError("定員に達しています", 409, "full");
    if (joining) {
      await tx.query(
        `insert into training_signups (session_id, user_id, signed_up_at) values ($1, $2, $3)
         on conflict (session_id, user_id) do update set signed_up_at = excluded.signed_up_at, cancelled_at = null`,
        [id, actor.id, now],
      );
    } else {
      await tx.query("update training_signups set cancelled_at = $3 where session_id = $1 and user_id = $2 and cancelled_at is null", [id, actor.id, now]);
    }
    await appendAudit(tx, { entityType: "training_session", entityId: id, actorUserId: actor.id, action: joining ? "training_signup" : "training_signup_cancel", payload: {} });
  });
}

export type Attendee = { sessionId: string; userId: string; name: string; department: string; attended: boolean; reported: boolean };

export async function attendeesOf(actor: Actor, courseId: string): Promise<Attendee[]> {
  assertManager(actor);
  const rows = await sql<{ session_id: string; user_id: string; name: string; department: string; attended_at: string | null; reported: number }>(
    `select g.session_id, g.user_id, u.name, u.department, g.attended_at,
            exists (select 1 from training_records r where r.session_id = g.session_id and r.user_id = g.user_id and r.revoked_at is null) as reported
     from training_signups g join training_sessions s on s.id = g.session_id join users u on u.id = g.user_id
     where s.course_id = $1 and g.cancelled_at is null order by u.name`,
    [courseId],
  );
  return rows.map((row) => ({ sessionId: row.session_id, userId: row.user_id, name: row.name, department: row.department, attended: Boolean(row.attended_at), reported: Boolean(row.reported) }));
}

export async function confirmAttendance(actor: Actor, sessionId: string, userId: string): Promise<{ recordId: string }> {
  assertManager(actor);
  const now = new Date().toISOString();
  return withTransaction(async (tx) => {
    const row = (
      await tx.query<{ starts_at: string; code: string; validity_months: number; version: number }>(
        `select s.starts_at, c.code, c.validity_months, c.version
         from training_signups g join training_sessions s on s.id = g.session_id join training_courses c on c.id = s.course_id
         where g.session_id = $1 and g.user_id = $2 and g.cancelled_at is null and s.cancelled_at is null`,
        [sessionId, userId],
      )
    )[0];
    if (!row) throw new AppError("申し込みが見つかりません", 404, "not_found");
    if (row.starts_at > now) throw new AppError("開始前の回の出席は確認できません", 409, "validation");
    await tx.query("update training_signups set attended_at = $3, attended_by = $4 where session_id = $1 and user_id = $2", [sessionId, userId, now, actor.id]);
    const recordId = await insertRecord(tx, {
      actor,
      userId,
      course: { code: row.code, validityMonths: Number(row.validity_months), version: Number(row.version) },
      completedOn: tokyoToday(new Date(row.starts_at)),
      source: "attendance",
      sessionId,
      note: "",
    });
    return { recordId };
  });
}

export async function revokeRecord(actor: Actor, id: string, reason: string): Promise<{ suspended: number }> {
  assertManager(actor);
  const why = reason.trim();
  if (!why || why.length > 500) throw new AppError("取り消す理由を500文字以内で入力してください", 400, "validation");
  const { suspended, notices } = await withTransaction(async (tx) => {
    const row = (
      await tx.query<{ user_id: string; course_id: string; expires_on: string; session_id: string | null }>(
        "update training_records set revoked_at = $2, revoked_by = $3, revoke_reason = $4 where id = $1 and revoked_at is null returning user_id, course_id, expires_on, session_id",
        [id, new Date().toISOString(), actor.id, why],
      )
    )[0];
    if (!row) throw new AppError("受講記録が見つかりません", 404, "not_found");
    if (row.session_id) await tx.query("update training_signups set attended_at = null, attended_by = null where session_id = $1 and user_id = $2", [row.session_id, row.user_id]);
    await appendAudit(tx, { entityType: "training_record", entityId: id, actorUserId: actor.id, action: "training_record_revoke", payload: { userId: row.user_id, reason: why } });
    const today = tokyoToday();
    const lacking = (await requiredStanding(tx, [row.user_id], today))?.get(row.user_id)?.lacking ?? [];
    const counted = String(row.expires_on).slice(0, 10) >= today;
    if (!counted || !lacking.some((course) => course.code === row.course_id)) return { suspended: 0, notices: [] };
    return suspendQualifications(tx, { actor, userId: row.user_id, trainingRecordId: id, reason: why, today });
  });
  for (const notice of notices) await safeNotify(notice);
  return { suspended };
}

export async function trainingOfYear(fiscalYear: number): Promise<{ courses: unknown[]; records: unknown[] }> {
  const month = String((await getSettings()).fiscalYearStartMonth).padStart(2, "0");
  const courses = await sql<CourseRow>(`${COURSES} order by c.code`);
  const records = await sql(
    `select r.id, r.user_id, u.name, r.course_id, r.course_version, r.completed_on, r.expires_on, r.source, r.note, r.revoked_at, r.revoke_reason
     from training_records r join users u on u.id = r.user_id
     where r.completed_on >= $1 and r.completed_on < $2 order by r.completed_on, r.id`,
    [`${fiscalYear}-${month}-01`, `${fiscalYear + 1}-${month}-01`],
  );
  return {
    courses: courses.map((row) => ({ code: row.code, kind: row.kind, required: Boolean(row.required), status: row.status, version: row.version, title: row.content.title, url: row.content.url })),
    records,
  };
}

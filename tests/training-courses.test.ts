// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, statSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, test } from "node:test";
import { GET as getFile } from "../app/api/training/files/[id]/route";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { getSettings, updateSettings } from "../src/server/settings";
import { importTrainingCsv, listTraining, listTrainingRoster, recordTraining, tokyoToday, updateTraining } from "../src/server/training";
import { attendeesOf, confirmAttendance, ensureCourses, getCourse, listCourses, reportCompletion, requiredStanding, revokeRecord, saveCourse, saveSession, signUp, trainingOfYear } from "../src/server/training-courses";
import { parseRange, receiveChunk, serveFile, startUpload } from "../src/server/training-files";
import { DEMO_USERS } from "../src/server/users";
import type { CourseInput } from "../src/shared/training";
import { actorOf, resetDb } from "./helpers";

const folder = mkdtempSync(path.join(tmpdir(), "ospo-training-"));
process.env.OSPO_TRAINING_DIR = folder;

beforeEach(resetDb);

const input = (patch: Partial<CourseInput> = {}): CourseInput => ({
  code: "OSS-2", kind: "content", required: false, validityMonths: 6, status: "published", title: "公開の前に", summary: "", url: "", body: "# 手順", files: [], ...patch,
});
const refuses = (code: string, status?: number) => (error: unknown) => error instanceof AppError && error.code === code && (!status || error.status === status);
const create = async (patch: Partial<CourseInput> = {}) => (await saveCourse(actorOf("sato"), input(patch), null, true)).id;
const standing = async () => (await requiredStanding({ query: sql }, [DEMO_USERS.tanaka.id]))?.get(DEMO_USERS.tanaka.id);
const main = async () => (await listCourses(actorOf("tanaka"))).find((course) => course.required)!;

async function upload(name: string, bytes: Buffer, chunk = bytes.length) {
  const { id } = await startUpload(actorOf("sato"), { name, size: bytes.length });
  for (let offset = 0; ; offset += chunk) {
    const part = bytes.subarray(offset, offset + chunk);
    const { file } = await receiveChunk(actorOf("sato"), { id, offset, declared: part.length, bytes: part });
    if (file) return file;
  }
}

test("1コースの設定と、別のコースIDの記録を引き継ぐ", async () => {
  await sql("delete from training_course_versions");
  await sql("delete from training_courses");
  await sql("update settings set extra = json_set(extra, '$.education.courseId', 'OSS 101/基礎', '$.education.guideUrl', 'https://example.com/a', '$.education.validityMonths', 24)");
  await sql("update training_records set course_id = 'OSS 101/基礎' where user_id = $1", [DEMO_USERS.tanaka.id]);
  await ensureCourses();
  await ensureCourses();
  const all = await listCourses(actorOf("sato"));
  assert.deepEqual(all.map(({ code, kind, status, required, validityMonths, url }) => ({ code, kind, status, required, validityMonths, url })), [
    { code: "OSS 101/基礎", kind: "link", status: "published", required: true, validityMonths: 24, url: "https://example.com/a" },
    { code: "ospo-basic", kind: "content", status: "archived", required: false, validityMonths: 24, url: "" },
  ]);
  assert.equal((await main()).state, "satisfied");
});

test("研修を求めない新しい環境では、最初の研修は下書きになる", async () => {
  await sql("delete from training_records");
  await sql("delete from training_course_versions");
  await sql("delete from training_courses");
  const settings = await getSettings();
  await updateSettings({ ...settings, education: { requiredContributionFirst: false, requiredPublication: false, requiredRenewal: false, requiredQualification: false } });
  await ensureCourses();
  assert.deepEqual(await listCourses(actorOf("tanaka")), []);
  assert.equal((await listCourses(actorOf("sato")))[0].status, "draft");
});

test("自己申告はすぐに記録され、同じ日に繰り返しても1件", async () => {
  const id = await create();
  assert.equal((await getCourse(actorOf("tanaka"), id)).state, "missing");
  await reportCompletion(actorOf("tanaka"), id);
  await reportCompletion(actorOf("tanaka"), id);
  assert.equal((await getCourse(actorOf("tanaka"), id)).state, "satisfied");
  const mine = (await listTraining(actorOf("tanaka"), true)).filter((record) => record.courseId === "OSS-2");
  assert.deepEqual(mine.map(({ source, completedOn }) => ({ source, completedOn })), [{ source: "self", completedOn: tokyoToday() }]);
  assert.equal((await getCourse(actorOf("suzuki"), id)).state, "missing");
});

test("取り消した記録は数えず、管理者が記録し直すまで申告できない", async () => {
  const course = await main();
  const record = (await listTraining(actorOf("tanaka"), true))[0];
  await assert.rejects(revokeRecord(actorOf("tanaka"), record.id, "理由"), refuses("forbidden"));
  await assert.rejects(revokeRecord(actorOf("sato"), record.id, " "), refuses("validation"));
  await revokeRecord(actorOf("sato"), record.id, "受講していない");
  assert.equal((await standing())?.state, "missing");
  assert.equal((await listTrainingRoster(actorOf("sato"), { q: DEMO_USERS.tanaka.email })).rows[0].status, "missing");
  await assert.rejects(reportCompletion(actorOf("tanaka"), course.id), refuses("revoked"));
  await recordTraining({ actor: actorOf("sato"), userIds: [DEMO_USERS.tanaka.id], completedOn: tokyoToday() });
  assert.equal((await standing())?.state, "satisfied");
  await reportCompletion(actorOf("tanaka"), course.id);
});

test("取り消しの後、管理者が前の記録を直しても申告できる", async () => {
  const id = await create();
  await recordTraining({ actor: actorOf("sato"), userIds: [DEMO_USERS.tanaka.id], courseId: "OSS-2", completedOn: "2025-01-10" });
  const { recordId } = await reportCompletion(actorOf("tanaka"), id);
  await revokeRecord(actorOf("sato"), recordId, "受講していない");
  await assert.rejects(reportCompletion(actorOf("tanaka"), id), refuses("revoked"));
  const old = (await listTraining(actorOf("tanaka"), true)).find((record) => record.completedOn === "2025-01-10")!;
  await updateTraining({ actor: actorOf("sato"), id: old.id, completedOn: tokyoToday() });
  await reportCompletion(actorOf("tanaka"), id);
});

test("必須の研修が複数あるときは、すべての受講が要る", async () => {
  const before = await standing();
  await assert.rejects(saveCourse(actorOf("sato"), input({ required: true }), null, false), refuses("confirm", 409));
  const id = await create({ required: true, validityMonths: 1 });
  assert.equal((await standing())?.state, "missing");
  assert.deepEqual((await standing())?.lacking.map((course) => course.id), [id]);
  await reportCompletion(actorOf("tanaka"), id);
  const after = await standing();
  assert.equal(after?.state, "satisfied");
  assert.ok(after!.expiresOn! < before!.expiresOn!);
});

test("最後の必須の研修を外すときは、確認を求める", async () => {
  const { id, code, version } = await main();
  const change = input({ code, kind: "link", url: "https://example.com", status: "archived", required: true });
  await assert.rejects(saveCourse(actorOf("sato"), change, { id, version }, false), refuses("confirm", 409));
  await saveCourse(actorOf("sato"), change, { id, version }, true);
  assert.equal(await requiredStanding({ query: sql }, [DEMO_USERS.tanaka.id]), null);
});

test("保存のたびに版が増え、古い画面からの保存は断る", async () => {
  const id = await create();
  await saveCourse(actorOf("sato"), input({ body: "[1, 2]" }), { id, version: 1 }, true);
  const course = await getCourse(actorOf("tanaka"), id);
  assert.deepEqual([course.version, course.body], [2, "[1, 2]"]);
  await assert.rejects(saveCourse(actorOf("sato"), input(), { id, version: 1 }, true), refuses("conflict", 409));
  assert.equal((await sql("select 1 from training_course_versions where course_id = $1", [id])).length, 2);
});

test("管理の権限がない人は、登録も下書きの閲覧もできない", async () => {
  const id = await create({ status: "draft" });
  await assert.rejects(getCourse(actorOf("tanaka"), id), refuses("not_found", 404));
  await assert.rejects(reportCompletion(actorOf("sato"), id), refuses("validation"));
  for (const user of ["tanaka", "suzuki", "takahashi"] as const) {
    await assert.rejects(saveCourse(actorOf(user), input({ code: "X" }), null, true), refuses("forbidden"));
    await assert.rejects(startUpload(actorOf(user), { name: "a.pdf", size: 10 }), refuses("forbidden"));
    await assert.rejects(attendeesOf(actorOf(user), id), refuses("forbidden"));
  }
});

test("対面研修は、定員まで申し込め、開始後に申告でき、出席確認が同じ記録に付く", async () => {
  const id = await create({ kind: "in_person", body: "" });
  const day = tokyoToday(new Date(Date.now() + 3 * 86_400_000));
  const { id: session } = await saveSession(actorOf("sato"), id, { startsAt: `${day}T13:00`, endsAt: `${day}T15:00`, place: "会議室A", capacity: 1 });
  await assert.rejects(reportCompletion(actorOf("tanaka"), id), refuses("validation"));
  const results = await Promise.allSettled([signUp(actorOf("tanaka"), session, true), signUp(actorOf("suzuki"), session, true)]);
  assert.deepEqual(results.map((item) => item.status), ["fulfilled", "rejected"]);
  await signUp(actorOf("tanaka"), session, false);
  await sql("update training_courses set status = 'archived' where id = $1", [id]);
  await assert.rejects(signUp(actorOf("tanaka"), session, true), refuses("validation"));
  await sql("update training_courses set status = 'published' where id = $1", [id]);
  await signUp(actorOf("tanaka"), session, true);
  await assert.rejects(confirmAttendance(actorOf("sato"), session, DEMO_USERS.tanaka.id), refuses("validation"));

  const past = new Date(Date.now() - 86_400_000).toISOString();
  await sql("update training_sessions set starts_at = $1, ends_at = $1 where id = $2", [past, session]);
  await assert.rejects(signUp(actorOf("tanaka"), session, false), refuses("validation"));
  await reportCompletion(actorOf("tanaka"), id);
  assert.deepEqual((await attendeesOf(actorOf("sato"), id)).map(({ attended, reported }) => ({ attended, reported })), [{ attended: false, reported: true }]);
  const { recordId } = await confirmAttendance(actorOf("sato"), session, DEMO_USERS.tanaka.id);
  const mine = (await listTraining(actorOf("tanaka"), true)).filter((record) => record.courseId === "OSS-2");
  assert.deepEqual(mine.map(({ id: record, source, completedOn }) => ({ record, source, completedOn })), [{ record: recordId, source: "attendance", completedOn: tokyoToday(new Date(past)) }]);
  await revokeRecord(actorOf("sato"), recordId, "欠席");
  assert.equal((await attendeesOf(actorOf("sato"), id))[0].attended, false);
});

test("CSVと名簿は、選んだ研修に記録する", async () => {
  await create();
  const csv = new TextEncoder().encode(`email,completed_on\n${DEMO_USERS.tanaka.email},${tokyoToday()}\n`);
  await importTrainingCsv({ actor: actorOf("sato"), bytes: csv, courseId: "OSS-2" });
  const roster = await listTrainingRoster(actorOf("sato"), { course: "OSS-2" });
  assert.deepEqual([roster.course, roster.summary.completed], ["OSS-2", 1]);
  assert.equal(roster.rows.find((row) => row.id === DEMO_USERS.tanaka.id)?.source, "csv");
});

test("ファイルは分けて受け取り、公開中の研修のものだけを見せる", async () => {
  const bytes = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(5000, 7)]);
  const file = await upload("資料 1.pdf", bytes, 1024);
  await assert.rejects(serveFile(actorOf("tanaka"), file.id, null), refuses("not_found", 404));
  const id = await create({ files: [file.id] });
  const whole = await serveFile(actorOf("tanaka"), file.id, null);
  assert.deepEqual(Buffer.from(await whole.arrayBuffer()), bytes);
  assert.equal(whole.headers.get("x-content-type-options"), "nosniff");
  const part = await serveFile(actorOf("tanaka"), file.id, "bytes=5-8");
  assert.deepEqual([part.status, part.headers.get("content-range"), await part.text()], [206, `bytes 5-8/${bytes.length}`, "1.7\n"]);
  assert.equal((await getFile(new Request("http://localhost/x"), { params: Promise.resolve({ id: file.id }) })).status, 401);

  for (const [version, status] of [[1, "draft"], [2, "archived"]] as const) {
    await saveCourse(actorOf("sato"), input({ files: [file.id], status }), { id, version }, true);
    await assert.rejects(serveFile(actorOf("tanaka"), file.id, null), refuses("not_found", 404), status);
  }

  await saveCourse(actorOf("sato"), input({ files: [] }), { id, version: 3 }, true);
  await assert.rejects(serveFile(actorOf("tanaka"), file.id, null), refuses("not_found", 404));
  for (const name of readdirSync(folder)) if (name !== ".incoming") rmSync(path.join(folder, name));
  await assert.rejects(serveFile(actorOf("sato"), file.id, null), refuses("file_missing", 404));
});

test("同じ中身を登録しても元のファイルを変えず、最後の分割は送り直せる", async () => {
  const bytes = Buffer.from("%PDF-1.7 同じ中身");
  await upload("a.pdf", bytes);
  const [stored] = readdirSync(folder).filter((name) => /^[0-9a-f]{64}$/.test(name) && statSync(path.join(folder, name)).size === bytes.length);
  utimesSync(path.join(folder, stored), 1000, 1000);
  const { id } = await startUpload(actorOf("sato"), { name: "b.pdf", size: bytes.length });
  const last = { id, offset: 0, declared: bytes.length, bytes };
  const first = await receiveChunk(actorOf("sato"), last);
  assert.deepEqual(await receiveChunk(actorOf("sato"), last), first);
  assert.equal(statSync(path.join(folder, stored)).mtimeMs, 1_000_000);
});

test("壊れた分割、合わない中身、許可していない種類は断る", async () => {
  const { id } = await startUpload(actorOf("sato"), { name: "a.pdf", size: 100 });
  const send = (offset: number, bytes: Buffer, declared = bytes.length) => receiveChunk(actorOf("sato"), { id, offset, declared, bytes });
  await assert.rejects(send(0, Buffer.alloc(10), 11), refuses("validation"));
  await assert.rejects(send(50, Buffer.alloc(10)), refuses("validation"));
  await assert.rejects(send(0, Buffer.alloc(101)), refuses("validation"));
  await assert.rejects(receiveChunk(actorOf("yamada"), { id, offset: 0, declared: 1, bytes: Buffer.alloc(1) }), refuses("not_found"));
  await assert.rejects(upload("page.pdf", Buffer.from("<html><script>1</script>")), refuses("validation"));
  await assert.rejects(startUpload(actorOf("sato"), { name: "page.html", size: 10 }), refuses("validation"));
  await assert.rejects(startUpload(actorOf("sato"), { name: "a.mp4", size: 2 ** 40 }), refuses("validation"));
  const odd = await upload("../..\\x\r\n\ud800.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]));
  assert.doesNotMatch(odd.name, /[\\/\r\n]/);
  assert.equal((await serveFile(actorOf("sato"), odd.id, null)).status, 200);
});

test("Range の解釈", () => {
  assert.deepEqual(parseRange("bytes=0-", 10), { start: 0, end: 9 });
  assert.deepEqual(parseRange("bytes=-3", 10), { start: 7, end: 9 });
  assert.deepEqual(parseRange("bytes=2-99", 10), { start: 2, end: 9 });
  assert.equal(parseRange("bytes=10-", 10), "unsatisfiable");
  assert.equal(parseRange("bytes=-0", 10), "unsatisfiable");
  assert.equal(parseRange("bytes=0-1,3-4", 10), null);
  assert.equal(parseRange(null, 10), null);
});

test("年度の控えに、その年度の記録と研修の一覧が入る", async () => {
  await sql("update training_records set completed_on = '2027-03-31' where user_id = $1", [DEMO_USERS.tanaka.id]);
  await sql("update training_records set completed_on = '2027-04-01' where user_id <> $1", [DEMO_USERS.tanaka.id]);
  const year = await trainingOfYear(2026);
  assert.deepEqual([year.courses.length, year.records.length], [1, 1]);
});

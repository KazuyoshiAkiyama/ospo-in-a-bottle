// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createInitialDemoState } from "../src/demo/seed";
import { addRecord, demoMustRetrain, demoRevoke } from "../src/demo/training";
import { verifyAuditChain } from "../src/server/audit";
import { sql, withTransaction } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { applyQualification, getQualification, qualifiedUserIds, renewQualification, transitionQualification } from "../src/server/prereview";
import { getSettings, updateSettings } from "../src/server/settings";
import { describeTraining, listTraining, recordTraining, tokyoToday } from "../src/server/training";
import { revokeRecord, saveCourse } from "../src/server/training-courses";
import { DEMO_USERS } from "../src/server/users";
import { actorOf, resetDb } from "./helpers";

const [tanaka, sato] = [() => actorOf("tanaka"), () => actorOf("sato")];
const id = DEMO_USERS.tanaka.id;
const refuses = (code: string) => (error: unknown) => error instanceof AppError && error.code === code;
const state = async () => (await getQualification(id))?.effectiveStatus;
const yesterday = new Date(Date.parse(`${tokyoToday()}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const badge = async () => (await qualifiedUserIds()).has(id);
const latestRecord = async () => (await listTraining(tanaka(), true)).filter((record) => !record.revoked)[0];
const audits = () => sql<{ entity_id: string; to_status: string; comment: string; payload: { trainingRecordId: string } }>("select entity_id, to_status, comment, payload from audit_events where entity_type = 'qualification' and action = 'suspend'");
const notices = () => sql<{ user_id: string }>("select user_id from notifications where title = '貢献者資格が停止されました'");

async function grant(): Promise<string> {
  const applied = await applyQualification({ actor: tanaka() });
  const consented = await transitionQualification({ actor: actorOf("suzuki"), qualificationId: applied.id, action: "approve", lockVersion: applied.lockVersion });
  await transitionQualification({ actor: sato(), qualificationId: applied.id, action: "approve", lockVersion: consented.lockVersion });
  return applied.id;
}

beforeEach(async () => {
  await resetDb();
  await sql("delete from qualification_accounts");
  await sql("delete from qualifications");
});

test("必須研修の記録を取り消すと、有効な資格も止まり、監査と通知に残る", async () => {
  const qualificationId = await grant();
  assert.deepEqual([await state(), await badge()], ["qualified", true]);
  const record = await latestRecord();
  assert.deepEqual(await revokeRecord(sato(), record.id, "受講していない"), { suspended: 1 });
  assert.deepEqual([await state(), await badge()], ["suspended", false]);
  assert.equal((await getQualification(id))?.suspendReason, "受講していない");
  assert.deepEqual((await audits()).map((item) => [item.entity_id, item.to_status, item.comment, item.payload.trainingRecordId]), [[qualificationId, "suspended", "受講していない", record.id]]);
  assert.deepEqual((await notices()).map((item) => item.user_id), [id]);
  assert.equal((await verifyAuditChain()).ok, true);
});

test("別の有効な記録が残るなら止めず、最後の1件を取り消すと止まる", async () => {
  await recordTraining({ actor: sato(), userIds: [id], completedOn: yesterday });
  await grant();
  const [first, second] = (await listTraining(tanaka(), true)).filter((record) => !record.revoked);
  assert.deepEqual(await revokeRecord(sato(), first.id, "重複"), { suspended: 0 });
  assert.deepEqual([await state(), (await audits()).length, (await notices()).length], ["qualified", 0, 0]);
  assert.deepEqual(await revokeRecord(sato(), second.id, "誤り"), { suspended: 1 });
  assert.equal(await state(), "suspended");
});

test("必須でない研修の取り消しと、別の必須研修の不足では止めない", async () => {
  await grant();
  const course = (code: string, required: boolean) =>
    saveCourse(sato(), { code, kind: "content", required, validityMonths: 6, status: "published", title: code, summary: "", url: "", body: "# a", files: [] }, null, true);
  await course("OPTIONAL", false);
  await course("LACKING", true);
  await recordTraining({ actor: sato(), userIds: [id], courseId: "OPTIONAL", completedOn: tokyoToday() });
  const optional = (await listTraining(tanaka(), true)).find((record) => record.courseId === "OPTIONAL")!;
  assert.deepEqual(await revokeRecord(sato(), optional.id, "誤り"), { suspended: 0 });
  await recordTraining({ actor: sato(), userIds: [id], completedOn: yesterday });
  const spare = (await listTraining(tanaka(), true)).find((record) => record.courseId !== "OPTIONAL")!;
  assert.deepEqual(await revokeRecord(sato(), spare.id, "重複"), { suspended: 0 });
  assert.equal(await state(), "qualified");
});

test("ほかの人の資格と、期限切れの資格には触れない", async () => {
  const qualificationId = await grant();
  await sql("insert into qualifications (id, developer_id, status, manager_id, expires_at) values ('q-other', $1, 'qualified', $2, '2099-01-01')", [DEMO_USERS.suzuki.id, id]);
  await sql("update qualifications set expires_at = '2020-01-01' where id = $1", [qualificationId]);
  assert.deepEqual(await revokeRecord(sato(), (await latestRecord()).id, "誤り"), { suspended: 0 });
  assert.equal(await state(), "expired");
  assert.equal((await qualifiedUserIds()).has(DEMO_USERS.suzuki.id), true);
});

test("すでに期限が切れていた記録の取り消しでは止めない", async () => {
  await grant();
  const record = await latestRecord();
  await sql("update training_records set expires_on = $1 where id = $2", [yesterday, record.id]);
  assert.deepEqual(await revokeRecord(sato(), record.id, "誤り"), { suspended: 0 });
  assert.equal(await state(), "qualified");
});

test("停止した資格では、申請に必要な研修を免除しない", async () => {
  const settings = await getSettings();
  await updateSettings({ ...settings, education: { ...settings.education, requiredPublication: true } });
  const current = await getSettings();
  const check = async () => (await withTransaction(async (tx) => describeTraining(tx, { userId: id, applicationId: "", type: "publication", renewedFrom: null, settings: current }))).state;
  await grant();
  assert.equal(await check(), "exempt");
  await revokeRecord(sato(), (await latestRecord()).id, "誤り");
  assert.equal(await check(), "missing");
});

test("監査に書けなければ、記録の取り消しも資格の停止も残らない", async () => {
  await grant();
  await sql("create trigger fail_suspend before insert on audit_events when new.action = 'suspend' begin select raise(abort, 'no audit'); end");
  await assert.rejects(revokeRecord(sato(), (await latestRecord()).id, "誤り"));
  await sql("drop trigger fail_suspend");
  assert.deepEqual([await state(), (await latestRecord()).revoked, (await notices()).length], ["qualified", false, 0]);
});

test("記録し直しても資格は止まったままで、申請し直すと戻る", async () => {
  const settings = await getSettings();
  await updateSettings({ ...settings, education: { ...settings.education, requiredQualification: true } });
  const qualificationId = await grant();
  await revokeRecord(sato(), (await latestRecord()).id, "誤り");
  await assert.rejects(applyQualification({ actor: tanaka() }), refuses("training_required"));
  await recordTraining({ actor: sato(), userIds: [id], completedOn: tokyoToday() });
  assert.equal(await state(), "suspended");
  await assert.rejects(renewQualification({ actor: tanaka(), qualificationId }), refuses("invalid_transition"));
  await grant();
  assert.deepEqual([await state(), await badge()], ["qualified", true]);
});

test("資格に研修を求めない設定でも、取り消された必須研修を受け直すまで、審査中の資格は付与できない", async () => {
  const settings = await getSettings();
  await updateSettings({ ...settings, education: { ...settings.education, requiredQualification: false }, prereview: { ...settings.prereview, qualificationManagerConsent: false } });
  const applied = await applyQualification({ actor: tanaka() });
  await revokeRecord(sato(), (await latestRecord()).id, "誤り");
  const approve = () => transitionQualification({ actor: sato(), qualificationId: applied.id, action: "approve", lockVersion: applied.lockVersion });
  await assert.rejects(approve(), refuses("training_required"));
  await assert.rejects(applyQualification({ actor: tanaka() }), refuses("training_required"));
  await recordTraining({ actor: sato(), userIds: [id], completedOn: tokyoToday() });
  await approve();
  assert.equal(await state(), "qualified");
});

test("デモでも、必須研修の取り消しで資格が止まる", () => {
  const demo = createInitialDemoState();
  const user = demo.qualifications.find((item) => item.effectiveStatus === "qualified")!.userId;
  const required = demo.courses.find((course) => course.required)!;
  const optional = demo.courses.find((course) => !course.required)!;
  const status = (state: typeof demo) => state.qualifications.find((item) => item.userId === user)?.effectiveStatus;
  assert.equal(status(demoRevoke(addRecord(demo, optional, user, "staff"), user, optional)), "qualified");
  const twice = demoRevoke(addRecord(demo, required, user, "staff"), user, required);
  assert.deepEqual([status(twice), status(demoRevoke(twice, user, required))], ["qualified", "suspended"]);
  const revoked = demoRevoke(demo, user, required);
  assert.deepEqual([demoMustRetrain(demo, user), demoMustRetrain(revoked, user), demoMustRetrain(addRecord(revoked, required, user, "staff"), user)], [false, true, false]);
});

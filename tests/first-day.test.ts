// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createApplication, getApplication, listInbox, saveApplication, transitionApplication } from "../src/server/applications";
import { loadSettingsFile } from "../src/server/config";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { loadExportRecords } from "../src/server/export";
import { listManagers } from "../src/server/managers";
import { applyQualification, getQualificationRecord, renewQualification } from "../src/server/prereview";
import { updateSettings } from "../src/server/settings";
import { actorOf, approveProject, contribution, fiscalYearNow, publication, resetDb } from "./helpers";

const stage = "application.approve.manager";
const needsManager = (error: unknown) => error instanceof AppError && error.code === "manager_required" && error.status === 400;
const accounts = [{ platform: "github", handle: "newcomer", profileUrl: "https://github.com/newcomer" }];
const newcomer = () => actorOf("tanaka", { managerId: null });

beforeEach(async () => {
  await resetDb();
  await sql("delete from training_records");
  await sql("update users set manager_id = null");
});

test("初期設定では、上長も受講記録もない社員が申請を提出でき、OSPO の確認だけで進む", async () => {
  await updateSettings(loadSettingsFile());
  await sql("delete from user_role_assignments where role_id = 'manager'");
  await approveProject();
  const fiscalYear = await fiscalYearNow();
  const first = await createApplication({ actor: newcomer(), type: "contribution", fiscalYear, submit: true, data: contribution() });
  const second = await createApplication({ actor: newcomer(), type: "publication", fiscalYear, submit: true, data: publication() });
  const detail = await getApplication(newcomer(), first.id);
  assert.equal(detail.status, "ospo_review");
  assert.equal(detail.manager, null);
  assert.equal((await getApplication(newcomer(), second.id)).status, "ospo_review");
  const approved = await transitionApplication({ actor: actorOf("sato"), applicationId: first.id, action: "approve", lockVersion: detail.lockVersion });
  assert.equal(approved.status, "completed");
  assert.deepEqual((await loadExportRecords(null, {}, false)).map((record) => record.managerName), ["", ""]);

  const qualification = await applyQualification({ actor: newcomer(), scopes: ["business_contribution"], accounts });
  assert.equal(qualification.status, "ospo_review");
  assert.equal((await getQualificationRecord(newcomer(), qualification.id)).managerName, "");
});

test("上長の承認を使う組織では、申請者が上長を選ぶまで提出できない", async () => {
  await updateSettings({ ...loadSettingsFile(), requireManagerApproval: true });
  const fiscalYear = await fiscalYearNow();
  const input = { actor: newcomer(), type: "contribution" as const, fiscalYear, data: contribution() };
  await assert.rejects(createApplication({ ...input, submit: true }), needsManager);
  await assert.rejects(createApplication({ ...input, submit: true, managerId: actorOf("sato").id }), needsManager);
  await assert.rejects(createApplication({ ...input, submit: true, managerId: newcomer().id }), needsManager);

  const draft = await createApplication({ ...input, submit: false });
  let detail = await getApplication(newcomer(), draft.id);
  assert.equal(detail.manager, null);
  assert.deepEqual(detail.managers.map((manager) => manager.name), ["Sho Suzuki"]);
  await assert.rejects(
    transitionApplication({ actor: newcomer(), applicationId: draft.id, action: "submit", lockVersion: detail.lockVersion }),
    needsManager,
  );
  await saveApplication({ actor: newcomer(), applicationId: draft.id, fiscalYear, data: contribution(), lockVersion: detail.lockVersion, managerId: actorOf("suzuki").id });
  detail = await getApplication(newcomer(), draft.id);
  await transitionApplication({ actor: newcomer(), applicationId: draft.id, action: "submit", lockVersion: detail.lockVersion });
  assert.deepEqual((await listInbox(actorOf("suzuki"))).map((item) => item.id), [draft.id]);
});

test("上長の候補は仕事をする人だけで、ほかにいなければ管理者を出す", async () => {
  const names = async (id: string) => (await listManagers({ query: sql }, id, stage)).map((manager) => manager.name);
  assert.deepEqual(await names(actorOf("tanaka").id), ["Sho Suzuki"]);
  assert.deepEqual(await names(actorOf("suzuki").id), ["Ichiro Yamada"]);
});

test("上長の同意を使い始めた組織では、更新のときに上長を選ぶ", async () => {
  await updateSettings(loadSettingsFile());
  const { id } = await applyQualification({ actor: newcomer(), scopes: ["business_contribution"], accounts });
  await sql("update qualifications set status = 'qualified', expires_at = '2020-01-01' where id = $1", [id]);
  const settings = loadSettingsFile();
  await updateSettings({ ...settings, prereview: { ...settings.prereview, qualificationManagerConsent: true } });
  await assert.rejects(renewQualification({ actor: newcomer(), qualificationId: id }), needsManager);
  const renewed = await renewQualification({ actor: newcomer(), qualificationId: id, managerId: actorOf("suzuki").id });
  assert.equal((await getQualificationRecord(actorOf("suzuki"), renewed.id)).managerId, actorOf("suzuki").id);
});

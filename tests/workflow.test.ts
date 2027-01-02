// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { verifyAuditChain } from "../src/server/audit";
import {
  createApplication,
  getApplication,
  saveApplication,
  transitionApplication,
} from "../src/server/applications";
import { AppError } from "../src/server/errors";
import { sql } from "../src/server/db";
import { getSettings, updateSettings } from "../src/server/settings";
import { actorOf, approveProject, contribution, fiscalYearNow, publication, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

test("公開申請は上長、OSPO、法務の順で完了する", async () => {
  const year = await fiscalYearNow();
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: year,
    data: publication(),
    submit: true,
  });
  let detail = await getApplication(actorOf("tanaka"), id);
  assert.equal(detail.status, "manager_review");
  assert.equal(detail.route, "申請 → 上長 → OSPO → 法務 → 完了");

  detail = await step(id, "suzuki", detail.lockVersion);
  assert.equal(detail.status, "ospo_review");
  detail = await step(id, "sato", detail.lockVersion);
  assert.equal(detail.status, "legal_review");
  detail = await step(id, "takahashi", detail.lockVersion);
  assert.equal(detail.status, "completed");

  const chain = await verifyAuditChain();
  assert.equal(chain.ok, true);
  assert.ok(chain.count >= 4);
});

test("貢献申請の標準経路は法務を通らず OSPO で完了する", async () => {
  await approveProject();
  const year = await fiscalYearNow();
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "contribution",
    fiscalYear: year,
    data: contribution(),
    submit: true,
  });
  let detail = await getApplication(actorOf("suzuki"), id);
  detail = await step(id, "suzuki", detail.lockVersion);
  assert.equal(detail.status, "ospo_review");
  detail = await step(id, "sato", detail.lockVersion);
  assert.equal(detail.status, "completed");
  assert.equal(detail.policy.legalRequired, false);
});

test("貢献申請は設定で法務審査を必須にできる", async () => {
  const settings = await getSettings();
  await updateSettings({ ...settings, contributionSimpleRoute: false });
  const year = await fiscalYearNow();
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "contribution",
    fiscalYear: year,
    data: contribution(),
    submit: true,
  });
  let detail = await step(id, "suzuki", (await getApplication(actorOf("suzuki"), id)).lockVersion);
  detail = await step(id, "sato", detail.lockVersion);
  assert.equal(detail.status, "legal_review");
});

test("上長承認を外すと申請直後に OSPO 審査へ進む", async () => {
  const settings = await getSettings();
  await updateSettings({ ...settings, requireManagerApproval: false });
  const year = await fiscalYearNow();
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: year,
    data: publication(),
    submit: true,
  });
  const detail = await getApplication(actorOf("sato"), id);
  assert.equal(detail.status, "ospo_review");
});

test("差戻しは新しい版を作り、修正して再申請できる", async () => {
  const year = await fiscalYearNow();
  const original = publication({ title: "公開A", description: "初期の概要" });
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: year,
    data: original,
    submit: true,
  });
  let detail = await getApplication(actorOf("suzuki"), id);
  await transitionApplication({
    actor: actorOf("suzuki"),
    applicationId: id,
    action: "send_back",
    comment: "概要を具体的にしてください",
    lockVersion: detail.lockVersion,
  });
  detail = await getApplication(actorOf("tanaka"), id);
  assert.equal(detail.status, "returned");
  assert.equal(detail.currentVersion, 2);
  assert.equal(detail.diff.length, 0);
  assert.equal(detail.canEdit, true);

  await saveApplication({
    actor: actorOf("tanaka"),
    applicationId: id,
    fiscalYear: year,
    lockVersion: detail.lockVersion,
    data: { ...original, description: "対象者を書いた概要" },
  });
  detail = await getApplication(actorOf("tanaka"), id);
  assert.equal(detail.diff.length, 1);
  assert.equal(detail.diff[0]?.label, "概要");
  assert.match(detail.diff[0]?.after ?? "", /対象者/);

  await transitionApplication({
    actor: actorOf("tanaka"),
    applicationId: id,
    action: "submit",
    lockVersion: detail.lockVersion,
  });
  detail = await getApplication(actorOf("suzuki"), id);
  assert.equal(detail.status, "manager_review");
  assert.equal(detail.currentVersion, 2);
  assert.equal(detail.viewingVersion, 2);
});

test("差戻しと却下にはコメントが必要で、却下後は進めない", async () => {
  const year = await fiscalYearNow();
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: year,
    data: publication(),
    submit: true,
  });
  const detail = await getApplication(actorOf("suzuki"), id);
  await assert.rejects(
    () =>
      transitionApplication({
        actor: actorOf("suzuki"),
        applicationId: id,
        action: "send_back",
        comment: "  ",
        lockVersion: detail.lockVersion,
      }),
    (error: unknown) => error instanceof AppError && error.code === "comment_required",
  );
  await transitionApplication({
    actor: actorOf("suzuki"),
    applicationId: id,
    action: "reject",
    comment: "時期を見直してください",
    lockVersion: detail.lockVersion,
  });
  const rejected = await getApplication(actorOf("tanaka"), id);
  assert.equal(rejected.status, "rejected");
  await assert.rejects(
    () =>
      transitionApplication({
        actor: actorOf("sato"),
        applicationId: id,
        action: "approve",
        lockVersion: rejected.lockVersion,
      }),
    (error: unknown) => error instanceof AppError && error.code === "invalid_transition",
  );
});

test("古いロック番号では二重に承認できない", async () => {
  const year = await fiscalYearNow();
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: year,
    data: publication(),
    submit: true,
  });
  const detail = await getApplication(actorOf("suzuki"), id);
  await transitionApplication({
    actor: actorOf("suzuki"),
    applicationId: id,
    action: "approve",
    lockVersion: detail.lockVersion,
    comment: "",
  });
  await assert.rejects(
    () =>
      transitionApplication({
        actor: actorOf("suzuki"),
        applicationId: id,
        action: "approve",
        lockVersion: detail.lockVersion,
        comment: "",
      }),
    (error: unknown) => error instanceof AppError && error.code === "conflict",
  );
  const after = await getApplication(actorOf("sato"), id);
  assert.equal(after.status, "ospo_review");
});

test("必須項目が足りない申請は提出できない", async () => {
  const year = await fiscalYearNow();
  await assert.rejects(
    () =>
      createApplication({
        actor: actorOf("tanaka"),
        type: "publication",
        fiscalYear: year,
        data: { title: "題だけ" },
        submit: true,
      }),
    (error: unknown) => error instanceof AppError && error.code === "validation",
  );
});

test("参照のみの年度は作成も承認もできない", async () => {
  const year = await fiscalYearNow();
  await assert.rejects(
    () =>
      createApplication({
        actor: actorOf("tanaka"),
        type: "publication",
        fiscalYear: year - 10,
        data: publication(),
        submit: false,
      }),
    (error: unknown) => error instanceof AppError && error.code === "fiscal_year_locked",
  );
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: year - 2,
    data: publication(),
    submit: true,
  });
  const settings = await getSettings();
  await updateSettings({ ...settings, retentionYears: 2 });
  const detail = await getApplication(actorOf("suzuki"), id);
  await assert.rejects(
    () =>
      transitionApplication({
        actor: actorOf("suzuki"),
        applicationId: id,
        action: "approve",
        lockVersion: detail.lockVersion,
      }),
    (error: unknown) => error instanceof AppError && error.code === "fiscal_year_locked",
  );
});

test("監査ログを書き換えると連鎖の検証が失敗する", async () => {
  const year = await fiscalYearNow();
  await createApplication({
    actor: actorOf("tanaka"),
    type: "contribution",
    fiscalYear: year,
    data: contribution(),
    submit: true,
  });
  assert.equal((await verifyAuditChain()).ok, true);
  await sql("update audit_events set comment = 'tampered' where action = 'submit'");
  assert.equal((await verifyAuditChain()).ok, false);
});

async function step(id: string, key: "suzuki" | "sato" | "takahashi", lockVersion: number) {
  await transitionApplication({
    actor: actorOf(key),
    applicationId: id,
    action: "approve",
    lockVersion,
    comment: "",
  });
  return getApplication(actorOf(key), id);
}

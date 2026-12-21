// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { verifyAuditChain } from "../src/server/audit";
import { createApplication, getApplication, renewApplication, transitionApplication } from "../src/server/applications";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { getSettings, updateSettings } from "../src/server/settings";
import { addMonths, recordTraining, tokyoToday } from "../src/server/training";
import { DEMO_USERS } from "../src/server/users";
import { actorOf, contribution, fiscalYearNow, publication, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

test("受講記録がない公開申請は提出できず、案内が出る", async () => {
  await clearTraining(DEMO_USERS.tanaka.id);
  const settings = await getSettings();
  await updateSettings({
    ...settings,
    education: { ...settings.education, guideUrl: "https://example.com/ospo-basic" },
  });
  const year = await fiscalYearNow();
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: year,
    data: publication(),
    submit: false,
  });
  await assert.rejects(
    () => transitionApplication({ actor: actorOf("tanaka"), applicationId: id, action: "submit", lockVersion: 1 }),
    (error: unknown) => {
      assert.ok(error instanceof AppError);
      assert.equal(error.status, 400);
      assert.match(error.message, /受講が必要/);
      assert.match(error.message, /https:\/\/example.com\/ospo-basic/);
      return true;
    },
  );
  const detail = await getApplication(actorOf("tanaka"), id);
  assert.equal(detail.status, "draft");
  assert.equal(detail.training.label, "未受講");
});

test("有効な受講記録があれば公開申請を提出できる", async () => {
  const year = await fiscalYearNow();
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: year,
    data: publication(),
    submit: true,
  });
  const detail = await getApplication(actorOf("tanaka"), id);
  assert.equal(detail.status, "manager_review");
  assert.equal(detail.training.label, "受講済み");
});

test("初回の貢献申請は受講記録が必要で、完了済みがあれば次は不要", async () => {
  await clearTraining(DEMO_USERS.tanaka.id);
  const year = await fiscalYearNow();
  await assert.rejects(
    () =>
      createApplication({
        actor: actorOf("tanaka"),
        type: "contribution",
        fiscalYear: year,
        data: contribution(),
        submit: true,
      }),
    (error: unknown) => error instanceof AppError && error.status === 400 && /受講が必要/.test(error.message),
  );

  await recordTraining({
    actor: actorOf("sato"),
    userIds: [DEMO_USERS.tanaka.id],
    completedOn: tokyoToday(),
  });
  const first = await createApplication({
    actor: actorOf("tanaka"),
    type: "contribution",
    fiscalYear: year,
    data: contribution(),
    submit: true,
  });
  await approveContribution(first.id);
  await clearTraining(DEMO_USERS.tanaka.id);
  const second = await createApplication({
    actor: actorOf("tanaka"),
    type: "contribution",
    fiscalYear: year,
    data: contribution({ title: "次の修正" }),
    submit: true,
  });
  assert.equal((await getApplication(actorOf("tanaka"), second.id)).status, "manager_review");
});

test("却下された貢献申請は初回判定に数えない", async () => {
  const year = await fiscalYearNow();
  const rejected = await createApplication({
    actor: actorOf("tanaka"),
    type: "contribution",
    fiscalYear: year,
    data: contribution(),
    submit: true,
  });
  let detail = await getApplication(actorOf("suzuki"), rejected.id);
  await transitionApplication({
    actor: actorOf("suzuki"),
    applicationId: rejected.id,
    action: "reject",
    comment: "今回は見送ります",
    lockVersion: detail.lockVersion,
  });
  await clearTraining(DEMO_USERS.tanaka.id);
  await assert.rejects(
    () =>
      createApplication({
        actor: actorOf("tanaka"),
        type: "contribution",
        fiscalYear: year,
        data: contribution({ title: "別の修正" }),
        submit: true,
      }),
    (error: unknown) => error instanceof AppError && error.code === "training_required",
  );
});

test("期限当日は提出でき、翌日は止まる", async () => {
  const today = tokyoToday();
  await sql(`update training_records set completed_on = $1::date, expires_on = $1::date where user_id = $2`, [today, DEMO_USERS.tanaka.id]);
  const year = await fiscalYearNow();
  const ok = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: year,
    data: publication(),
    submit: true,
  });
  assert.equal((await getApplication(actorOf("tanaka"), ok.id)).status, "manager_review");

  const yesterday = shift(today, -1);
  await sql(`update training_records set expires_on = $1::date where user_id = $2`, [yesterday, DEMO_USERS.tanaka.id]);
  await assert.rejects(
    () =>
      createApplication({
        actor: actorOf("tanaka"),
        type: "publication",
        fiscalYear: year,
        data: publication({ title: "期限切れの公開" }),
        submit: true,
      }),
    (error: unknown) => error instanceof AppError && /期限/.test(error.message),
  );
});

test("公開申請の研修チェックは設定で外せる", async () => {
  await clearTraining(DEMO_USERS.tanaka.id);
  const settings = await getSettings();
  await updateSettings({ ...settings, education: { ...settings.education, requiredPublication: false } });
  const year = await fiscalYearNow();
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: year,
    data: publication(),
    submit: true,
  });
  assert.equal((await getApplication(actorOf("tanaka"), id)).status, "manager_review");
});

test("申請者は受講記録を登録できない", async () => {
  await assert.rejects(
    () => recordTraining({ actor: actorOf("tanaka"), userIds: [DEMO_USERS.tanaka.id], completedOn: tokyoToday() }),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
});

test("OSPO がまとめて登録すると監査ログに残る", async () => {
  await clearTraining(DEMO_USERS.tanaka.id);
  const recorded = await recordTraining({
    actor: actorOf("sato"),
    userIds: [DEMO_USERS.tanaka.id, DEMO_USERS.suzuki.id],
    completedOn: "2026-04-01",
    note: "集合研修",
  });
  assert.equal(recorded.ids.length, 2);
  const chain = await verifyAuditChain();
  assert.equal(chain.ok, true);
  const events = await sql<{ n: number }>("select count(*)::int as n from audit_events where action = 'training_record'");
  assert.equal(Number(events[0]?.n), 2);
});

test("再申請は元の申請に紐づき、既定では研修を求めない", async () => {
  const year = await fiscalYearNow();
  const original = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: year,
    data: publication(),
    submit: true,
  });
  let detail = await getApplication(actorOf("suzuki"), original.id);
  detail = await step(original.id, "suzuki", detail.lockVersion);
  detail = await step(original.id, "sato", detail.lockVersion);
  await step(original.id, "takahashi", detail.lockVersion);
  await clearTraining(DEMO_USERS.tanaka.id);
  const renewed = await renewApplication({ actor: actorOf("tanaka"), applicationId: original.id });
  const draft = await getApplication(actorOf("tanaka"), renewed.id);
  assert.equal(draft.renewedFrom, original.id);
  assert.equal(draft.status, "draft");
  await transitionApplication({ actor: actorOf("tanaka"), applicationId: renewed.id, action: "submit", lockVersion: draft.lockVersion });
  assert.equal((await getApplication(actorOf("tanaka"), renewed.id)).status, "manager_review");

  const settings = await getSettings();
  await updateSettings({ ...settings, education: { ...settings.education, requiredRenewal: true } });
  const again = await renewApplication({ actor: actorOf("tanaka"), applicationId: original.id });
  const againDetail = await getApplication(actorOf("tanaka"), again.id);
  await assert.rejects(
    () => transitionApplication({ actor: actorOf("tanaka"), applicationId: again.id, action: "submit", lockVersion: againDetail.lockVersion }),
    (error: unknown) => error instanceof AppError && error.code === "training_required",
  );
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
});

async function clearTraining(userId: string): Promise<void> {
  await sql("delete from training_records where user_id = $1", [userId]);
}

async function approveContribution(id: string): Promise<void> {
  let detail = await getApplication(actorOf("suzuki"), id);
  detail = await step(id, "suzuki", detail.lockVersion);
  await step(id, "sato", detail.lockVersion);
}

async function step(id: string, actor: "suzuki" | "sato" | "takahashi", lockVersion: number) {
  await transitionApplication({ actor: actorOf(actor), applicationId: id, action: "approve", lockVersion, comment: "よいです" });
  return getApplication(actorOf("tanaka"), id);
}

function shift(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

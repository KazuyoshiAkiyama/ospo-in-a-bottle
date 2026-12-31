// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { verifyAuditChain } from "../src/server/audit";
import { createApplication, getApplication, transitionApplication } from "../src/server/applications";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import {
  applyQualification,
  decideProjectTier,
  getProject,
  listWaitingQualifications,
  qualifiedUserIds,
  registerProject,
  renewQualification,
  submitContributionNote,
  transitionQualification,
  type ProjectTier,
} from "../src/server/prereview";
import { getSettings, updateSettings } from "../src/server/settings";
import { addMonths, tokyoToday } from "../src/server/training";
import { DEMO_USERS } from "../src/server/users";
import { actorOf, contribution, fiscalYearNow, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

test("事前承認にすると審査済みになり、期限と監査が残る", async () => {
  const created = await registerProject({ actor: actorOf("sato"), name: "queue-js", repoUrl: "https://example.com/queue-js/" });
  const project = await decideProjectTier({ actor: actorOf("sato"), projectId: created.id, tier: "preapproved" });
  assert.equal(project.effectiveStatus, "approved");
  assert.equal(project.statusLabel, "審査済み");
  assert.equal(project.tierLabel, "事前承認");
  assert.equal(project.expiresOn, addMonths(tokyoToday(), 12));
  assert.equal(project.repoUrl, "https://example.com/queue-js");
  const audit = await sql<{ n: number }>(
    "select count(*)::int as n from audit_events where entity_type = 'project' and entity_id = $1 and action = 'decide'",
    [project.id],
  );
  assert.equal(Number(audit[0]?.n), 1);
  const events = await sql<{ n: number }>("select count(*)::int as n from domain_events where event = 'ProjectTierDecided'");
  assert.equal(Number(events[0]?.n), 1);
  const requested = await registerProject({ actor: actorOf("tanaka"), name: "x", repoUrl: "https://example.com/x" });
  const pending = await getProject(actorOf("tanaka"), requested.id);
  assert.equal(pending.status, "candidate");
  await assert.rejects(
    () => decideProjectTier({ actor: actorOf("tanaka"), projectId: requested.id, tier: "preapproved" }),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
  await assert.rejects(
    () => getProject(actorOf("suzuki"), requested.id),
    (error: unknown) => error instanceof AppError && error.status === 404,
  );
  assert.equal((await verifyAuditChain()).ok, true);
});

test("受講済みの申請は上長同意待ちになり、上長に届く", async () => {
  const applied = await applyQualification({ actor: actorOf("tanaka"), note: "アカウントは業務用です" });
  assert.equal(applied.status, "manager_consent");
  const notes = await sql<{ title: string; user_id: string }>(
    "select title, user_id from notifications where title = '資格の同意のお願い'",
  );
  assert.equal(notes.length, 1);
  assert.equal(notes[0]?.user_id, DEMO_USERS.suzuki.id);
});

test("受講記録がないと資格は申請できない", async () => {
  await sql("delete from training_records where user_id = $1", [DEMO_USERS.tanaka.id]);
  await assert.rejects(
    () => applyQualification({ actor: actorOf("tanaka") }),
    (error: unknown) => {
      assert.ok(error instanceof AppError);
      assert.equal(error.status, 400);
      assert.match(error.message, /受講/);
      return true;
    },
  );
  const rows = await sql<{ n: number }>("select count(*)::int as n from qualifications");
  assert.equal(Number(rows[0]?.n), 0);
});

test("担当でない上長は資格に同意できない", async () => {
  const applied = await applyQualification({ actor: actorOf("tanaka") });
  await assert.rejects(
    () =>
      transitionQualification({
        actor: actorOf("yamada", { role: "manager", roles: ["manager"] }),
        qualificationId: applied.id,
        action: "approve",
        lockVersion: applied.lockVersion,
      }),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
  const status = await sql<{ status: string }>("select status from qualifications where id = $1", [applied.id]);
  assert.equal(status[0]?.status, "manager_consent");
});

test("付与した資格の期限は付与日と研修期限の早いほう", async () => {
  const sooner = addMonths(tokyoToday(), 3);
  await sql("update training_records set expires_on = $2 where user_id = $1", [DEMO_USERS.tanaka.id, sooner]);
  const applied = await applyQualification({ actor: actorOf("tanaka") });
  const consented = await transitionQualification({
    actor: actorOf("suzuki"),
    qualificationId: applied.id,
    action: "approve",
    lockVersion: applied.lockVersion,
    comment: "同意します",
  });
  assert.equal(consented.status, "ospo_review");
  const granted = await transitionQualification({
    actor: actorOf("sato"),
    qualificationId: applied.id,
    action: "approve",
    lockVersion: consented.lockVersion,
  });
  assert.equal(granted.status, "qualified");
  const row = await sql<{ expires_on: string }>("select expires_at::date::text as expires_on from qualifications where id = $1", [applied.id]);
  assert.equal(String(row[0]?.expires_on).slice(0, 10), sooner);
  const events = await sql<{ n: number }>("select count(*)::int as n from domain_events where event = 'QualificationGranted'");
  assert.equal(Number(events[0]?.n), 1);
});

test("期限切れの資格は更新で再び上長同意待ちになる", async () => {
  const applied = await applyQualification({ actor: actorOf("tanaka") });
  const consented = await transitionQualification({
    actor: actorOf("suzuki"),
    qualificationId: applied.id,
    action: "approve",
    lockVersion: applied.lockVersion,
  });
  await transitionQualification({
    actor: actorOf("sato"),
    qualificationId: applied.id,
    action: "approve",
    lockVersion: consented.lockVersion,
  });
  const today = tokyoToday();
  await sql("update qualifications set expires_at = $2 where id = $1", [applied.id, `${today}T03:00:00.000Z`]);
  await assert.rejects(
    () => renewQualification({ actor: actorOf("tanaka"), qualificationId: applied.id }),
    (error: unknown) => error instanceof AppError && error.status === 409,
  );
  await sql("update qualifications set expires_at = $2 where id = $1", [applied.id, `${shiftDays(today, -1)}T03:00:00.000Z`]);
  const renewed = await renewQualification({ actor: actorOf("tanaka"), qualificationId: applied.id });
  assert.equal(renewed.status, "manager_consent");
  const link = await sql<{ renewed_from: string }>("select renewed_from from qualifications where id = $1", [renewed.id]);
  assert.equal(link[0]?.renewed_from, applied.id);
  const notes = await sql<{ user_id: string }>(
    "select user_id from notifications where title = '資格の同意のお願い' order by created_at desc limit 1",
  );
  assert.equal(notes[0]?.user_id, DEMO_USERS.suzuki.id);
});

test("事前承認と有効な資格なら届け出になり、上長への承認依頼は出ない", async () => {
  const project = await openProject("queue-js", "https://example.com/queue-js", "preapproved");
  await grantTanaka();
  const before = await sql<{ n: number }>("select count(*)::int as n from notifications where title = '承認のお願い'");
  const note = await submitContributionNote({
    actor: actorOf("tanaka"),
    projectId: project.id,
    content: "再試行のパッチを上流へ出しました。",
    outOfScope: false,
  });
  assert.equal(note.status, "notified");
  assert.equal(note.statusLabel, "届け出済み");
  assert.equal(note.fallbackApplicationId, null);
  const after = await sql<{ n: number }>("select count(*)::int as n from notifications where title = '承認のお願い'");
  assert.equal(Number(after[0]?.n), Number(before[0]?.n));
  const events = await sql<{ n: number }>("select count(*)::int as n from domain_events where event = 'ContributionNoteSubmitted'");
  assert.equal(Number(events[0]?.n), 1);
});

test("個別審査と再審査と範囲外は通常申請の下書きになる", async () => {
  await grantTanaka();
  const individual = await openProject("needs-review", "https://example.com/needs-review", "individual");
  const converted = await submitContributionNote({
    actor: actorOf("tanaka"),
    projectId: individual.id,
    content: "個別案件の修正です。",
  });
  assert.equal(converted.status, "converted");
  assert.match(converted.fallbackReason, /個別の申請が必要/);
  assert.ok(converted.fallbackApplicationId);
  const draft = await getApplication(actorOf("tanaka"), converted.fallbackApplicationId);
  assert.equal(draft.status, "draft");
  assert.equal(draft.data.description, "個別案件の修正です。");
  const events = await sql<{ n: number }>(
    "select count(*)::int as n from domain_events where event = 'ContributionNoteConverted'",
  );
  assert.equal(Number(events[0]?.n), 1);

  const reviewing = await openProject("old-tool", "https://example.com/old-tool", "preapproved");
  const { markProjectForRereview } = await import("../src/server/prereview");
  await markProjectForRereview({ actor: actorOf("sato"), projectId: reviewing.id, reason: "ライセンス変更" });
  const again = await submitContributionNote({
    actor: actorOf("tanaka"),
    projectId: reviewing.id,
    content: "再審査中の修正です。",
  });
  assert.equal(again.status, "converted");
  assert.match(again.fallbackReason, /再審査/);

  const conditional = await openProject("cond-lib", "https://example.com/cond-lib", "conditional");
  const inside = await submitContributionNote({
    actor: actorOf("tanaka"),
    projectId: conditional.id,
    content: "条件の範囲内です。",
    outOfScope: false,
  });
  assert.equal(inside.status, "notified");
  const outside = await submitContributionNote({
    actor: actorOf("tanaka"),
    projectId: conditional.id,
    content: "ライセンスを変えます。",
    outOfScope: true,
  });
  assert.equal(outside.status, "converted");
  assert.match(outside.fallbackReason, /範囲外/);
});

test("貢献禁止のプロジェクトは提出できず、理由が出る", async () => {
  await openProject("closed-oss", "https://example.com/closed-oss", "prohibited", {
    prohibitionReason: "社外へのコード提出が禁止されています。",
  });
  const year = await fiscalYearNow();
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "contribution",
    fiscalYear: year,
    submit: false,
    data: contribution({ repositoryUrl: "https://example.com/closed-oss/", projectName: "closed-oss" }),
  });
  await assert.rejects(
    () => transitionApplication({ actor: actorOf("tanaka"), applicationId: id, action: "submit", lockVersion: 1 }),
    (error: unknown) => {
      assert.ok(error instanceof AppError);
      assert.equal(error.status, 400);
      assert.match(error.message, /社外へのコード提出が禁止/);
      return true;
    },
  );
  const status = await sql<{ status: string }>("select status from applications where id = $1", [id]);
  assert.equal(status[0]?.status, "draft");
  const project = await getProject(actorOf("tanaka"), (await sql<{ id: string }>("select id from projects limit 1"))[0].id);
  await assert.rejects(
    () => submitContributionNote({ actor: actorOf("tanaka"), projectId: project.id, content: "出したい" }),
    (error: unknown) => error instanceof AppError && /禁止/.test(error.message),
  );
});

test("高速ルートを切ると届け出を作れず、貢献申請を案内する", async () => {
  const settings = await getSettings();
  await updateSettings({ ...settings, prereview: { ...settings.prereview, fastRouteEnabled: false } });
  const kept = await getSettings();
  assert.equal(kept.prereview.fastRouteEnabled, false);
  assert.equal(kept.education.courseId, settings.education.courseId);
  const project = await openProject("queue-js", "https://example.com/queue-js", "preapproved");
  await grantTanaka();
  await assert.rejects(
    () => submitContributionNote({ actor: actorOf("tanaka"), projectId: project.id, content: "届け出たい" }),
    (error: unknown) => {
      assert.ok(error instanceof AppError);
      assert.equal(error.code, "fast_route_disabled");
      assert.match(error.message, /貢献申請/);
      return true;
    },
  );
  const notes = await sql<{ n: number }>("select count(*)::int as n from contribution_notifications");
  assert.equal(Number(notes[0]?.n), 0);
});

test("有効な資格があると初回の貢献申請は研修なしで提出でき、資格で免除と出る", async () => {
  await grantTanaka();
  await sql("delete from training_records where user_id = $1", [DEMO_USERS.tanaka.id]);
  const year = await fiscalYearNow();
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "contribution",
    fiscalYear: year,
    submit: true,
    data: contribution(),
  });
  const detail = await getApplication(actorOf("tanaka"), id);
  assert.equal(detail.status, "manager_review");
  assert.equal(detail.training.label, "資格で免除");
  assert.equal((await verifyAuditChain()).ok, true);
});

test("審査の期限当日は届け出でき、翌日は通常申請になる", async () => {
  const project = await openProject("queue-js", "https://example.com/queue-js", "preapproved");
  await grantTanaka();
  const today = tokyoToday();
  await sql("update projects set expires_at = $2 where id = $1", [project.id, `${today}T03:00:00.000Z`]);
  const fresh = await submitContributionNote({ actor: actorOf("tanaka"), projectId: project.id, content: "期限内です。" });
  assert.equal(fresh.status, "notified");
  await sql("update projects set expires_at = $2 where id = $1", [project.id, `${shiftDays(today, -1)}T03:00:00.000Z`]);
  const stale = await submitContributionNote({ actor: actorOf("tanaka"), projectId: project.id, content: "期限後です。" });
  assert.equal(stale.status, "converted");
  assert.match(stale.fallbackReason, /再審査/);
});

async function openProject(name: string, repoUrl: string, tier: ProjectTier, extra?: { prohibitionReason?: string }) {
  const created = await registerProject({ actor: actorOf("sato"), name, repoUrl });
  return decideProjectTier({
    actor: actorOf("sato"),
    projectId: created.id,
    tier,
    prohibitionReason: extra?.prohibitionReason,
  });
}

async function grantTanaka(): Promise<void> {
  const applied = await applyQualification({ actor: actorOf("tanaka") });
  const consented = await transitionQualification({
    actor: actorOf("suzuki"),
    qualificationId: applied.id,
    action: "approve",
    lockVersion: applied.lockVersion,
  });
  await transitionQualification({
    actor: actorOf("sato"),
    qualificationId: applied.id,
    action: "approve",
    lockVersion: consented.lockVersion,
  });
}

function shiftDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

test("同意・付与待ちは次に判断する人だけに出て、バッジは有効な資格だけに付く", async () => {
  const waiting = async () =>
    Object.fromEntries(await Promise.all((["tanaka", "suzuki", "sato", "takahashi"] as const).map(async (user) => [user, (await listWaitingQualifications(actorOf(user))).length])));
  const applied = await applyQualification({ actor: actorOf("tanaka") });
  assert.deepEqual(await waiting(), { tanaka: 0, suzuki: 1, sato: 0, takahashi: 0 });
  const consented = await transitionQualification({ actor: actorOf("suzuki"), qualificationId: applied.id, action: "approve", lockVersion: applied.lockVersion });
  assert.deepEqual(await waiting(), { tanaka: 0, suzuki: 0, sato: 1, takahashi: 0 });
  assert.deepEqual([...(await qualifiedUserIds())], []);
  await transitionQualification({ actor: actorOf("sato"), qualificationId: applied.id, action: "approve", lockVersion: consented.lockVersion });
  assert.deepEqual([...(await qualifiedUserIds())], [DEMO_USERS.tanaka.id]);
  await sql("update qualifications set expires_at = $2 where id = $1", [applied.id, `${shiftDays(tokyoToday(), -1)}T03:00:00.000Z`]);
  assert.deepEqual([...(await qualifiedUserIds())], []);
});

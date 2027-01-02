// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { beforeEach, test } from "node:test";
import { getApplication, saveApplication, transitionApplication } from "../src/server/applications";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { applyToEvent, getEvent, listEvents, publishEvent, recommendEvent } from "../src/server/events";
import { currentFiscalYear } from "../src/server/fiscal";
import { getSettings, updateSettings } from "../src/server/settings";
import { convertTicket, createTicket } from "../src/server/tickets";
import { DEMO_USERS } from "../src/server/users";
import type { Actor, WorkflowAction } from "../src/server/types";
import { actorOf, fiscalYearNow, resetDb, uploadPdf } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

async function published(title = "開発者会議") {
  const created = await recommendEvent({
    actor: actorOf("tanaka"),
    title,
    url: "https://example.com/devconf",
    startsOn: "2026-09-12",
    location: "東京",
  });
  await publishEvent({ actor: actorOf("sato"), eventId: created.id });
  return created.id;
}

async function act(actor: Actor, applicationId: string, action: WorkflowAction, comment = "") {
  const detail = await getApplication(actorOf("tanaka"), applicationId);
  return transitionApplication({ actor, applicationId, action, comment, lockVersion: detail.lockVersion });
}

test("推薦したイベントを登録すると一覧に出て、詳細から申請できる", async () => {
  const id = await recommendEvent({
    actor: actorOf("tanaka"),
    title: "開発者会議",
    url: "https://example.com/devconf",
    startsOn: "2026-09-12",
  });
  const before = await listEvents(actorOf("suzuki"));
  assert.equal(before.some((event) => event.id === id.id), false);
  await publishEvent({ actor: actorOf("sato"), eventId: id.id });
  const listed = await listEvents(actorOf("suzuki"));
  assert.equal(listed.some((event) => event.title === "開発者会議" && event.status === "published"), true);
  const detail = await getEvent(actorOf("tanaka"), id.id);
  assert.equal(detail.url, "https://example.com/devconf");
  const application = await applyToEvent({
    actor: actorOf("tanaka"),
    eventId: id.id,
    type: "event_attendance",
    data: { purpose: "発表を聞くためです。" },
  });
  const draft = await getApplication(actorOf("tanaka"), application.id);
  assert.equal(draft.eventId, id.id);
  assert.equal(draft.data.eventName, "開発者会議");
});

test("参加申請はイベント情報を引き継ぎ、提出すると上長審査になる", async () => {
  const eventId = await published();
  const created = await applyToEvent({
    actor: actorOf("tanaka"),
    eventId,
    type: "event_attendance",
    submit: true,
    data: { purpose: "社内の公開手順に活かします。" },
  });
  const detail = await getApplication(actorOf("tanaka"), created.id);
  assert.equal(detail.status, "manager_review");
  assert.equal(detail.data.eventUrl, "https://example.com/devconf");
  assert.equal(detail.data.startsOn, "2026-09-12");
  assert.equal(detail.route.includes("承認"), true);
  assert.equal(detail.route.includes("法務"), false);
});

test("登壇は OSPO の承認だけで承認済みになる", async () => {
  const eventId = await published();
  const created = await applyToEvent({
    actor: actorOf("tanaka"),
    eventId,
    type: "event_talk",
    submit: true,
    data: { materialsReview: [await uploadPdf(actorOf("tanaka"))], talkTitle: "窓口の作り方", abstract: "設定ファイルだけで経路を変える話です。" },
  });
  await act(actorOf("suzuki"), created.id, "approve");
  const approved = await act(actorOf("sato"), created.id, "approve");
  assert.equal(approved.status, "approved");
  const detail = await getApplication(actorOf("tanaka"), created.id);
  assert.equal(detail.policy.legalRequired, false);
});

test("法務へ回すと法務審査になり、法務の承認で承認済みになる", async () => {
  const eventId = await published();
  const created = await applyToEvent({
    actor: actorOf("tanaka"),
    eventId,
    type: "event_talk",
    submit: true,
    data: { materialsReview: [await uploadPdf(actorOf("tanaka"))], talkTitle: "窓口の作り方", abstract: "法務確認が必要な発表です。" },
  });
  await act(actorOf("suzuki"), created.id, "approve");
  const sent = await act(actorOf("sato"), created.id, "to_legal");
  assert.equal(sent.status, "legal_review");
  const mid = await getApplication(actorOf("tanaka"), created.id);
  assert.equal(mid.policy.legalRequired, true);
  assert.equal(mid.route.includes("法務"), true);
  const approved = await act(actorOf("takahashi"), created.id, "approve");
  assert.equal(approved.status, "approved");
});

test("スポンサーの差戻しはコメントがないと止まる", async () => {
  const eventId = await published();
  const created = await applyToEvent({
    actor: actorOf("tanaka"),
    eventId,
    type: "sponsorship",
    submit: true,
    data: { kind: "sponsor", purpose: "ブースではなく協賛です。" },
  });
  await act(actorOf("suzuki"), created.id, "approve");
  await assert.rejects(
    () => act(actorOf("sato"), created.id, "send_back"),
    (error: unknown) => error instanceof AppError && error.code === "comment_required",
  );
  const detail = await getApplication(actorOf("sato"), created.id);
  assert.equal(detail.status, "ospo_review");
});

test("差し戻した参加申請を直して再提出すると差分が出る", async () => {
  const eventId = await published();
  const created = await applyToEvent({
    actor: actorOf("tanaka"),
    eventId,
    type: "event_attendance",
    submit: true,
    data: { purpose: "最初の目的です。" },
  });
  await act(actorOf("suzuki"), created.id, "send_back", "目的を具体的にしてください");
  const returned = await getApplication(actorOf("tanaka"), created.id);
  await saveApplication({
    actor: actorOf("tanaka"),
    applicationId: created.id,
    fiscalYear: returned.fiscalYear,
    lockVersion: returned.lockVersion,
    data: { ...returned.data, purpose: "社内の公開手順に活かすためです。" },
  });
  const edited = await getApplication(actorOf("tanaka"), created.id);
  await transitionApplication({
    actor: actorOf("tanaka"),
    applicationId: created.id,
    action: "submit",
    lockVersion: edited.lockVersion,
  });
  const again = await getApplication(actorOf("tanaka"), created.id);
  assert.equal(again.currentVersion, 2);
  assert.equal(again.diff.some((change) => change.field === "purpose"), true);
});

test("承認後の事後報告で完了する", async () => {
  const eventId = await published();
  const created = await applyToEvent({
    actor: actorOf("tanaka"),
    eventId,
    type: "event_attendance",
    submit: true,
    data: { purpose: "参加します。" },
  });
  await act(actorOf("suzuki"), created.id, "approve");
  await act(actorOf("sato"), created.id, "approve");
  await assert.rejects(
    () => act(actorOf("tanaka"), created.id, "report"),
    (error: unknown) => error instanceof AppError && error.code === "comment_required",
  );
  const done = await act(actorOf("tanaka"), created.id, "report", "参加し、手順を共有しました。");
  assert.equal(done.status, "completed");
});

test("進行中の申請は設定を変えても作ったときの経路を保つ", async () => {
  const eventId = await published();
  const first = await applyToEvent({
    actor: actorOf("tanaka"),
    eventId,
    type: "event_attendance",
    submit: true,
    data: { purpose: "先に出した申請です。" },
  });
  const settings = await getSettings();
  await updateSettings({ ...settings, events: { ...settings.events, managerApproval: false } });
  const kept = await getApplication(actorOf("tanaka"), first.id);
  assert.equal(kept.status, "manager_review");
  assert.equal(kept.policy.managerRequired, true);
  const second = await applyToEvent({
    actor: actorOf("tanaka"),
    eventId,
    type: "event_attendance",
    submit: true,
    data: { purpose: "設定変更後の申請です。" },
  });
  const next = await getApplication(actorOf("tanaka"), second.id);
  assert.equal(next.status, "ospo_review");
  assert.equal(next.policy.managerRequired, false);
});

test("参照のみの旧年度ではイベント申請を作れない", async () => {
  const settings = await getSettings();
  const year = currentFiscalYear(new Date(), settings.fiscalYearStartMonth) - settings.retentionYears;
  const id = randomUUID();
  await sql(
    `insert into events (id, title, url, status, fiscal_year, recommended_by)
     values ($1, '旧イベント', 'https://example.com/old-event', 'published', $2, $3)`,
    [id, year, DEMO_USERS.tanaka.id],
  );
  await assert.rejects(
    () =>
      applyToEvent({
        actor: actorOf("tanaka"),
        eventId: id,
        type: "event_attendance",
        data: { purpose: "古い年度です。" },
      }),
    (error: unknown) => error instanceof AppError && error.status === 403 && String((error as AppError).message).includes("参照のみ"),
  );
});

test("開発者は公開できず、担当でない上長は承認できない", async () => {
  const created = await recommendEvent({
    actor: actorOf("tanaka"),
    title: "開発者会議",
    url: "https://example.com/devconf",
  });
  await assert.rejects(
    () => publishEvent({ actor: actorOf("tanaka"), eventId: created.id }),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
  await publishEvent({ actor: actorOf("sato"), eventId: created.id });
  const application = await applyToEvent({
    actor: actorOf("tanaka"),
    eventId: created.id,
    type: "event_attendance",
    submit: true,
    data: { purpose: "参加します。" },
  });
  const other = actorOf("suzuki", { id: "66666666-6666-4666-8666-666666666666", name: "別の上長" });
  await assert.rejects(
    () => act(other, application.id, "approve"),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
});

test("スポンサーを法務必須にすると OSPO の承認は法務へ進む", async () => {
  const settings = await getSettings();
  await updateSettings({ ...settings, events: { ...settings.events, requireLegalForSponsorship: true } });
  const eventId = await published("展示会");
  const created = await applyToEvent({
    actor: actorOf("tanaka"),
    eventId,
    type: "sponsorship",
    submit: true,
    data: { kind: "booth", purpose: "展示で窓口を紹介します。" },
  });
  const draft = await getApplication(actorOf("tanaka"), created.id);
  assert.equal(draft.policy.legalRequired, true);
  await act(actorOf("suzuki"), created.id, "approve");
  const sent = await act(actorOf("sato"), created.id, "approve");
  assert.equal(sent.status, "legal_review");
});

test("問い合わせから参加申請の下書きを作れる", async () => {
  const ticket = await createTicket({
    actor: actorOf("tanaka"),
    title: "開発者会議に出たい",
    body: "参加の可否を先に相談したいです。",
    relatedRepoUrl: "https://example.com/devconf",
  });
  const converted = await convertTicket({ actor: actorOf("sato"), ticketId: ticket.id, targetWorkflow: "event_attendance" });
  const draft = await getApplication(actorOf("tanaka"), converted.draftId);
  assert.equal(draft.type, "event_attendance");
  assert.equal(draft.applicant.id, DEMO_USERS.tanaka.id);
  assert.equal(draft.status, "draft");
  const year = await fiscalYearNow();
  assert.equal(draft.fiscalYear, year);
});

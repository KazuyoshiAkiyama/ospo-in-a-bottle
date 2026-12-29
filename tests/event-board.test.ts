// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { getApplication } from "../src/server/applications";
import {
  commentOnCfpDraft,
  createTalkApplicationFromCfp,
  getCfpDraft,
  listMyCfpDrafts,
  openCfpDraft,
  saveSpeakerBio,
  runCfpReminderSweep,
  shareCfpDraft,
  updateCfpDraft,
  upsertCfpDraft,
} from "../src/server/cfp";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import {
  createAttendanceDraft,
  getEventCatalogEntry,
  createTalkDraft,
  getEventOrganizerView,
  listEventCatalog,
  updateEventCatalog,
} from "../src/server/event-board";
import { publishEvent, recommendEvent } from "../src/server/events";
import { featureEnabled } from "../src/server/features";
import { tokyoToday } from "../src/server/training";
import { myEventState } from "../src/shared/event-catalog";
import type { Actor } from "../src/server/types";
import type { Capability } from "../src/shared/capabilities";
import { actorOf, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});
afterEach(() => {
  delete process.env.OSPO_FEATURES;
});

function without(key: Parameters<typeof actorOf>[0], ...removed: Capability[]): Actor {
  const actor = actorOf(key);
  return { ...actor, capabilities: new Set([...actor.capabilities].filter((item) => !removed.includes(item))) };
}

function only(key: Parameters<typeof actorOf>[0], ...held: Capability[]): Actor {
  return actorOf(key, { capabilities: new Set(held) });
}

function day(offset: number): string {
  const base = new Date(`${tokyoToday()}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + offset);
  return base.toISOString().slice(0, 10);
}

async function published(title: string, startsOn: string, extra: { location?: string; cfpDeadline?: string } = {}) {
  const created = await recommendEvent({
    actor: actorOf("sato"),
    title,
    url: "https://example.com/event",
    startsOn,
    location: extra.location ?? "大阪",
    cfpDeadline: extra.cfpDeadline,
  });
  return created.id;
}

async function status(promise: Promise<unknown>): Promise<number> {
  try {
    await promise;
    return 200;
  } catch (error) {
    return error instanceof AppError ? error.status : 500;
  }
}

test("一覧は開催予定を日付順に先に出し、終了したイベントを分け、自分の状況を付ける", async () => {
  const later = await published("Later Conf", day(40));
  const soon = await published("Soon Meetup", day(5), { location: "オンライン", cfpDeadline: day(2) });
  await published("Past Conf", day(-20));
  await updateEventCatalog({ actor: actorOf("sato"), eventId: soon, format: "online", limits: { abstract: 900 } });
  const draft = await createAttendanceDraft({ actor: actorOf("tanaka"), eventId: later });
  const catalog = await listEventCatalog(actorOf("tanaka"));
  assert.deepEqual(catalog.upcoming.map((event) => event.title), ["Soon Meetup", "Later Conf"]);
  assert.deepEqual(catalog.past.map((event) => event.title), ["Past Conf"]);
  assert.equal(catalog.upcoming[0]?.cfpOpen, true);
  assert.equal(catalog.upcoming[0]?.cfpDaysLeft, 2);
  assert.equal(catalog.upcoming[0]?.format, "online");
  assert.equal(catalog.upcoming[1]?.myState, "draft");
  assert.equal(catalog.upcoming[1]?.myApplications[0]?.id, draft.id);
  const online = await listEventCatalog(actorOf("tanaka"), { format: "online" });
  assert.deepEqual(online.upcoming.map((event) => event.title), ["Soon Meetup"]);
  const cfp = await listEventCatalog(actorOf("tanaka"), { cfpOpen: true });
  assert.deepEqual(cfp.upcoming.map((event) => event.title), ["Soon Meetup"]);
  const search = await listEventCatalog(actorOf("tanaka"), { q: "later" });
  assert.deepEqual(search.upcoming.map((event) => event.title), ["Later Conf"]);
  const month = await listEventCatalog(actorOf("tanaka"), { month: day(40).slice(0, 7) });
  assert.equal(month.upcoming.some((event) => event.title === "Later Conf"), true);
});

test("候補のイベントは推薦した本人と OSPO だけが一覧で見られる", async () => {
  await recommendEvent({ actor: actorOf("tanaka"), title: "Candidate", url: "https://example.com/c", startsOn: day(10) });
  const mine = await listEventCatalog(actorOf("tanaka"));
  assert.equal(mine.upcoming.length, 1);
  const ospo = await listEventCatalog(actorOf("sato"));
  assert.equal(ospo.upcoming.length, 1);
  const manager = await listEventCatalog(actorOf("suzuki"));
  assert.equal(manager.upcoming.length, 0);
});

test("参加申請の下書きはイベント情報を引き継ぎ、二重に作らない", async () => {
  const eventId = await published("Summit", day(30));
  const first = await createAttendanceDraft({ actor: actorOf("tanaka"), eventId });
  assert.equal(first.existing, false);
  const detail = await getApplication(actorOf("tanaka"), first.id);
  assert.equal(detail.status, "draft");
  assert.equal(detail.data.eventName, "Summit");
  assert.equal(detail.data.eventUrl, "https://example.com/event");
  assert.equal(detail.data.startsOn, day(30));
  const again = await createAttendanceDraft({ actor: actorOf("tanaka"), eventId });
  assert.deepEqual(again, { id: first.id, existing: true });
  const other = await createAttendanceDraft({ actor: actorOf("yamada"), eventId });
  assert.equal(other.existing, false);
  const talk = await createTalkDraft({ actor: actorOf("tanaka"), eventId });
  assert.equal(talk.existing, false);
  assert.notEqual(talk.id, first.id);
});

test("候補のイベントには申請の下書きを作れない", async () => {
  const created = await recommendEvent({ actor: actorOf("tanaka"), title: "Candidate", url: "https://example.com/c", startsOn: day(10) });
  assert.equal(await status(createAttendanceDraft({ actor: actorOf("tanaka"), eventId: created.id })), 400);
  await publishEvent({ actor: actorOf("sato"), eventId: created.id });
  assert.equal(await status(createAttendanceDraft({ actor: actorOf("tanaka"), eventId: created.id })), 200);
});

test("主催者ビューは OSPO と管理者だけで、申請者と登壇者を分けて出す", async () => {
  const eventId = await published("Summit", day(30));
  await createAttendanceDraft({ actor: actorOf("tanaka"), eventId });
  await createTalkDraft({ actor: actorOf("yamada"), eventId });
  const view = await getEventOrganizerView(actorOf("sato"), eventId);
  assert.equal(view.attendance.length, 1);
  assert.equal(view.attendance[0]?.applicantName, "Misaki Tanaka");
  assert.equal(view.talks.length, 1);
  assert.equal(await status(getEventOrganizerView(actorOf("tanaka"), eventId)), 403);
  assert.equal(await status(getEventOrganizerView(actorOf("suzuki"), eventId)), 403);
  assert.equal(await status(updateEventCatalog({ actor: actorOf("tanaka"), eventId, format: "online" })), 403);
});

test("CFP の下書きは本人・共有相手・OSPO だけが見られ、編集は本人だけ", async () => {
  const eventId = await published("Summit", day(30), { cfpDeadline: day(10) });
  await updateEventCatalog({ actor: actorOf("sato"), eventId, cfpUrl: "https://example.com/cfp", limits: { title: 50 } });
  const draft = await upsertCfpDraft({
    actor: actorOf("tanaka"),
    eventId,
    fields: { title: "Fast license checks", abstract: "How we did it", bio: "Engineer" },
    checklist: { confidentiality: true },
  });
  assert.equal(draft.title, "Fast license checks");
  assert.equal(draft.limits.title, 50);
  assert.equal(draft.cfpUrl, "https://example.com/cfp");
  assert.equal(draft.checklist.confidentiality, true);
  const same = await openCfpDraft({ actor: actorOf("tanaka"), eventId });
  assert.equal(same.id, draft.id);
  assert.equal(await status(getCfpDraft(actorOf("suzuki"), draft.id)), 403);
  assert.equal((await getCfpDraft(actorOf("sato"), draft.id)).access, "staff");
  await shareCfpDraft({ actor: actorOf("tanaka"), draftId: draft.id, userId: actorOf("suzuki").id });
  assert.equal((await getCfpDraft(actorOf("suzuki"), draft.id)).canEdit, false);
  assert.equal(await status(updateCfpDraft({ actor: actorOf("suzuki"), draftId: draft.id, fields: { title: "x" } })), 403);
  assert.equal(await status(updateCfpDraft({ actor: actorOf("sato"), draftId: draft.id, fields: { title: "x" } })), 403);
  assert.equal(await status(shareCfpDraft({ actor: actorOf("suzuki"), draftId: draft.id, userId: actorOf("sato").id })), 403);
  await commentOnCfpDraft({ actor: actorOf("suzuki"), draftId: draft.id, body: "Add a number" });
  const seen = await getCfpDraft(actorOf("tanaka"), draft.id);
  assert.equal(seen.comments.length, 1);
  assert.equal(seen.comments[0]?.authorName, "Sho Suzuki");
  const shared = await listMyCfpDrafts(actorOf("suzuki"));
  assert.equal(shared[0]?.relation, "shared");
  await shareCfpDraft({ actor: actorOf("tanaka"), draftId: draft.id, userId: actorOf("suzuki").id, remove: true });
  assert.equal(await status(getCfpDraft(actorOf("suzuki"), draft.id)), 403);
});

test("自己紹介は次のイベントの下書きに引き継がれ、結果を記録できる", async () => {
  const a = await published("A", day(30));
  const b = await published("B", day(60));
  const draft = await openCfpDraft({ actor: actorOf("tanaka"), eventId: a });
  await updateCfpDraft({ actor: actorOf("tanaka"), draftId: draft.id, fields: { bio: "Reusable bio" }, saveBioAsDefault: true, result: "submitted" });
  const next = await openCfpDraft({ actor: actorOf("tanaka"), eventId: b });
  assert.equal(next.bio, "Reusable bio");
  assert.equal((await getCfpDraft(actorOf("tanaka"), draft.id)).result, "submitted");
  assert.equal(await status(updateCfpDraft({ actor: actorOf("tanaka"), draftId: draft.id, result: "won" })), 400);
});

test("CFP の下書きから登壇申請の下書きを作り、二重に作らない", async () => {
  const eventId = await published("Summit", day(30));
  const draft = await upsertCfpDraft({ actor: actorOf("tanaka"), eventId, fields: { title: "Talk title", abstract: "Talk abstract" } });
  const created = await createTalkApplicationFromCfp({ actor: actorOf("tanaka"), draftId: draft.id });
  const app = await getApplication(actorOf("tanaka"), created.id);
  assert.equal(app.type, "event_talk");
  assert.equal(app.status, "draft");
  assert.equal(app.data.talkTitle, "Talk title");
  assert.equal(app.data.abstract, "Talk abstract");
  assert.equal(app.eventId, eventId);
  const again = await createTalkApplicationFromCfp({ actor: actorOf("tanaka"), draftId: draft.id });
  assert.equal(again.id, created.id);
  assert.equal(await status(createTalkApplicationFromCfp({ actor: actorOf("sato"), draftId: draft.id })), 403);
});

test("CFP 締切のお知らせは提出前の下書きに一度ずつ届く", async () => {
  const eventId = await published("Summit", day(30), { cfpDeadline: day(3) });
  const draft = await openCfpDraft({ actor: actorOf("tanaka"), eventId });
  assert.equal(await runCfpReminderSweep(), 1);
  assert.equal(await runCfpReminderSweep(), 0);
  const notices = await sql<{ n: number }>("select count(*)::int as n from notifications where user_id = $1 and title = 'CFP締切のお知らせ'", [actorOf("tanaka").id]);
  assert.equal(Number(notices[0]?.n), 1);
  await updateCfpDraft({ actor: actorOf("tanaka"), draftId: draft.id, result: "submitted" });
  assert.equal(await runCfpReminderSweep(day(2)), 0);
});

test("features.cfp が false なら CFP は見つからない扱いになる", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ospo-features-"));
  const previous = process.cwd();
  try {
    process.chdir(dir);
    assert.equal(featureEnabled("cfp"), true);
    const { mkdirSync } = await import("node:fs");
    mkdirSync(path.join(dir, "config"));
    writeFileSync(path.join(dir, "config", "plugins.yaml"), "notifier: log\nfeatures:\n  cfp: false\n");
    assert.equal(featureEnabled("cfp"), false);
    writeFileSync(path.join(dir, "config", "plugins.yaml"), "notifier: log\nfeatures: {}\n");
    assert.equal(featureEnabled("cfp"), true);
  } finally {
    process.chdir(previous);
  }
});

test("自分の状況は登壇予定、参加承認済み、申請中の順にまとめる", () => {
  assert.equal(myEventState([{ type: "event_talk", status: "approved" }]), "speaking");
  assert.equal(myEventState([{ type: "event_attendance", status: "completed" }]), "approved");
  assert.equal(myEventState([{ type: "event_attendance", status: "ospo_review" }]), "applied");
  assert.equal(myEventState([{ type: "event_attendance", status: "rejected" }]), "rejected");
  assert.equal(myEventState([]), "none");
});

/** tanaka's draft, shared with suzuki. */
async function sharedDraft() {
  const eventId = await published("Summit", day(30), { cfpDeadline: day(10) });
  const draft = await upsertCfpDraft({ actor: actorOf("tanaka"), eventId, fields: { title: "Talk title" } });
  await shareCfpDraft({ actor: actorOf("tanaka"), draftId: draft.id, userId: actorOf("suzuki").id });
  return { eventId, draftId: draft.id };
}

/** Status of every write on a draft: edit, share, convert, comment. */
async function cfpWrites(actor: Actor, draftId: string): Promise<number[]> {
  return [
    await status(updateCfpDraft({ actor, draftId, fields: { title: "x" } })),
    await status(shareCfpDraft({ actor, draftId, userId: actorOf("takahashi").id })),
    await status(createTalkApplicationFromCfp({ actor, draftId })),
    await status(commentOnCfpDraft({ actor, draftId, body: "note" })),
  ];
}

test("CFP の下書きを書く権限を失った本人は、読めず、書けない", async () => {
  const { eventId, draftId } = await sharedDraft();
  const owner = without("tanaka", "cfp.write.own");
  assert.equal(await status(getCfpDraft(owner, draftId)), 403);
  assert.equal(await status(openCfpDraft({ actor: owner, eventId })), 403);
  assert.deepEqual(await listMyCfpDrafts(owner), []);
  assert.deepEqual(await cfpWrites(owner, draftId), [403, 403, 403, 403]);
  assert.equal(await status(saveSpeakerBio(owner, "bio")), 403);
});

test("CFP の共有相手は、コメントの権限があるときだけ読めて、コメントしかできない", async () => {
  const { draftId } = await sharedDraft();
  const reader = only("suzuki", "events.read", "cfp.comment");
  assert.equal((await getCfpDraft(reader, draftId)).access, "shared");
  assert.deepEqual(await cfpWrites(reader, draftId), [403, 403, 403, 200]);
  const revoked = without("suzuki", "cfp.comment");
  assert.equal(await status(getCfpDraft(revoked, draftId)), 403);
  assert.equal(await status(commentOnCfpDraft({ actor: revoked, draftId, body: "note" })), 403);
  assert.deepEqual(await listMyCfpDrafts(revoked), []);
});

test("CFP を確認する権限の人は、すべての下書きを読んでコメントできるが、直せない", async () => {
  const { draftId } = await sharedDraft();
  const reviewer = only("takahashi", "events.read", "cfp.review");
  const seen = await getCfpDraft(reviewer, draftId);
  assert.deepEqual([seen.access, seen.canEdit], ["staff", false]);
  assert.deepEqual(await cfpWrites(reviewer, draftId), [403, 403, 403, 200]);
});

test("共有されていない人は、CFP の下書きを読めず、何もできない", async () => {
  const { draftId } = await sharedDraft();
  const stranger = actorOf("takahashi");
  assert.equal(await status(getCfpDraft(stranger, draftId)), 403);
  assert.deepEqual(await listMyCfpDrafts(stranger), []);
  assert.deepEqual(await cfpWrites(stranger, draftId), [403, 403, 403, 403]);
});

test("プレビューでは CFP の下書きを読めるが、書けない", async () => {
  const { draftId } = await sharedDraft();
  const preview = actorOf("tanaka", { stage: "preview" });
  assert.equal((await getCfpDraft(preview, draftId)).title, "Talk title");
  assert.deepEqual(await cfpWrites(preview, draftId), [403, 403, 403, 403]);
});

test("主催者ビューの CFP の下書きは、CFP を確認する権限の人にだけ出る", async () => {
  const { eventId, draftId } = await sharedDraft();
  await createAttendanceDraft({ actor: actorOf("tanaka"), eventId });
  const organizer = only("suzuki", "events.read", "events.organizer.read");
  const view = await getEventOrganizerView(organizer, eventId);
  assert.equal(view.attendance.length, 1);
  assert.deepEqual(view.cfpDrafts, []);
  const reviewer = only("suzuki", "events.read", "events.organizer.read", "cfp.review");
  assert.deepEqual((await getEventOrganizerView(reviewer, eventId)).cfpDrafts.map((item) => item.draftId), [draftId]);
  assert.equal(await status(getEventOrganizerView(only("suzuki", "events.read", "cfp.review"), eventId)), 403);
  assert.equal(await status(updateEventCatalog({ actor: organizer, eventId, format: "online" })), 403);
  assert.equal(await status(updateEventCatalog({ actor: only("suzuki", "events.read", "events.manage"), eventId, format: "online" })), 200);
});

test("CFP を切ると CFP の操作は 404 になり、主催者ビューに下書きは出ない", async () => {
  const { eventId, draftId } = await sharedDraft();
  await createAttendanceDraft({ actor: actorOf("tanaka"), eventId });
  process.env.OSPO_FEATURES = "cfp=off";
  const owner = actorOf("tanaka");
  assert.equal(await status(getCfpDraft(owner, draftId)), 404);
  assert.equal(await status(openCfpDraft({ actor: owner, eventId })), 404);
  assert.equal(await status(listMyCfpDrafts(owner)), 404);
  assert.deepEqual(await cfpWrites(owner, draftId), [404, 404, 404, 404]);
  assert.equal(await runCfpReminderSweep(day(9)), 0);
  const view = await getEventOrganizerView(actorOf("sato"), eventId);
  assert.equal(view.attendance.length, 1);
  assert.deepEqual(view.cfpDrafts, []);
});

test("CFP から申請へ写すと申請の版が進み、参照のみの年度には書けない", async () => {
  const eventId = await published("Summit", day(30));
  const tanaka = actorOf("tanaka");
  const talk = await createTalkDraft({ actor: tanaka, eventId });
  const before = await getApplication(tanaka, talk.id);
  const draft = await upsertCfpDraft({ actor: tanaka, eventId, fields: { title: "Talk title", abstract: "Talk abstract" } });
  await sql("update applications set fiscal_year = 2000 where id = $1", [talk.id]);
  await assert.rejects(createTalkApplicationFromCfp({ actor: tanaka, draftId: draft.id }), { code: "fiscal_year_locked" });
  await sql("update applications set fiscal_year = $2 where id = $1", [talk.id, before.fiscalYear]);
  await createTalkApplicationFromCfp({ actor: tanaka, draftId: draft.id });
  const after = await getApplication(tanaka, talk.id);
  assert.equal(after.data.abstract, "Talk abstract");
  assert.equal(after.lockVersion, before.lockVersion + 1);
});

test("利用を止めた人には CFP 締切を知らせない", async () => {
  const eventId = await published("Summit", day(30), { cfpDeadline: day(2) });
  await upsertCfpDraft({ actor: actorOf("tanaka"), eventId, fields: { title: "T" } });
  await sql("update users set active = 0 where id = $1", [actorOf("tanaka").id]);
  assert.equal(await runCfpReminderSweep(day(0)), 0);
});

test("CFP を切ると、イベントから下書きへのリンクも消える", async () => {
  const eventId = await published("Summit", day(30));
  await upsertCfpDraft({ actor: actorOf("tanaka"), eventId, fields: { title: "T" } });
  assert.ok((await getEventCatalogEntry(actorOf("tanaka"), eventId)).cfpDraftId);
  process.env.OSPO_FEATURES = "cfp=off";
  assert.equal((await getEventCatalogEntry(actorOf("tanaka"), eventId)).cfpDraftId, null);
});

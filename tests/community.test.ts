// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import {
  createCommunityPost,
  deleteCommunityPost,
  editCommunityPost,
  getCommunityThread,
  listCommunityTimeline,
  moderateCommunityPost,
  reactCommunityPost,
  replyCommunityPost,
  reportCommunityPost,
} from "../src/server/community";
import { recipientsFor } from "../src/plugins/notifier/smtp";
import { sql } from "../src/server/db";
import { listNotices } from "../src/server/notices";
import { assignTicket, convertTicket, getTicket, listTickets } from "../src/server/tickets";
import { DEMO_USERS } from "../src/server/users";
import type { Actor } from "../src/server/types";
import type { Capability } from "../src/shared/capabilities";
import { actorOf, resetDb } from "./helpers";

beforeEach(resetDb);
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

const refused = { status: 403 };

async function noticesOf(userId: string): Promise<{ title: string; href: string }[]> {
  return sql<{ title: string; href: string }>("select title, href from notifications where user_id = $1", [userId]);
}

test("見る権限が無い人には、一覧もスレッドも見せない", async () => {
  const { id } = await createCommunityPost(actorOf("tanaka"), { body: "こんにちは" });
  const actor = without("suzuki", "community.read");
  await assert.rejects(listCommunityTimeline(actor), refused);
  await assert.rejects(getCommunityThread(actor, id), refused);
});

test("見る権限だけでは、投稿、返信、リアクション、報告ができない", async () => {
  const { id } = await createCommunityPost(actorOf("tanaka"), { body: "こんにちは" });
  const reader = only("suzuki", "community.read");
  assert.equal((await getCommunityThread(reader, id)).root.body, "こんにちは");
  await assert.rejects(createCommunityPost(reader, { body: "x" }), refused);
  await assert.rejects(replyCommunityPost(reader, { threadId: id, body: "x" }), refused);
  await assert.rejects(reactCommunityPost(reader, id, "like"), refused);
  await assert.rejects(reportCommunityPost(reader, id, "理由"), refused);
});

test("投稿する権限を失った人は、自分の投稿も直せず、消せない", async () => {
  const { id } = await createCommunityPost(actorOf("tanaka"), { body: "こんにちは" });
  const actor = without("tanaka", "community.post");
  const { root } = await getCommunityThread(actor, id);
  assert.deepEqual([root.canEdit, root.canDelete], [false, false]);
  await assert.rejects(editCommunityPost(actor, id, { body: "y" }), refused);
  await assert.rejects(deleteCommunityPost(actor, id), refused);
});

test("非表示にした投稿は、管理する権限を持つ人だけが読める", async () => {
  const { id } = await createCommunityPost(actorOf("tanaka"), { body: "こんにちは" });
  await assert.rejects(moderateCommunityPost(actorOf("suzuki"), id, "hide"), refused);
  await moderateCommunityPost(only("suzuki", "community.read", "community.moderate"), id, "hide");
  await assert.rejects(getCommunityThread(actorOf("tanaka"), id), { status: 404 });
  assert.equal((await getCommunityThread(actorOf("sato"), id)).root.body, "こんにちは");
});

test("呼びかけた人に知らせが届き、停止した人には届かない", async () => {
  const handle = DEMO_USERS.suzuki.email.split("@")[0];
  await createCommunityPost(actorOf("tanaka"), { body: `@${handle} さん` });
  assert.equal((await noticesOf(DEMO_USERS.suzuki.id)).length, 1);
  await sql("delete from notifications");
  await sql("update users set active = 0 where id = $1", [DEMO_USERS.suzuki.id]);
  await createCommunityPost(actorOf("tanaka"), { body: `@${handle} さん` });
  assert.equal((await noticesOf(DEMO_USERS.suzuki.id)).length, 0);
});

test("報告は OSPO に1件だけ知らされ、件数は報告を見る権限を持つ人にだけ見える", async () => {
  const { id } = await createCommunityPost(actorOf("tanaka"), { body: "こんにちは" });
  const { ticketId } = await reportCommunityPost(actorOf("suzuki"), id, "宣伝です");
  const told = (await listNotices(actorOf("sato"))).filter((item) => item.href === `/tickets/${ticketId}`);
  assert.equal(told.length, 1);
  assert.equal((await listNotices(actorOf("tanaka"))).some((item) => item.href === `/tickets/${ticketId}`), false);
  assert.equal((await getCommunityThread(actorOf("sato"), id)).root.reportCount, 1);
  assert.equal((await getCommunityThread(only("sato", "community.read", "community.moderate"), id)).root.reportCount, 0);
});

test("非表示のスレッドの返信は、番号を知っていても読めず、直せず、反応も報告もできない", async () => {
  const { id } = await createCommunityPost(actorOf("tanaka"), { body: "本文" });
  const reply = await replyCommunityPost(actorOf("tanaka"), { threadId: id, body: "返信の本文" });
  await moderateCommunityPost(actorOf("sato"), id, "hide");
  await sql("delete from notifications");
  const handle = DEMO_USERS.suzuki.email.split("@")[0];
  await assert.rejects(editCommunityPost(actorOf("tanaka"), reply.id, { body: `@${handle} 直した本文` }), { status: 404 });
  await assert.rejects(reactCommunityPost(actorOf("suzuki"), reply.id, "like"), { status: 404 });
  await assert.rejects(reportCommunityPost(actorOf("suzuki"), reply.id, "理由"), { status: 404 });
  assert.equal((await noticesOf(DEMO_USERS.suzuki.id)).length, 0);
});

test("消した投稿の本文は、検索しても見つからない", async () => {
  const { id } = await createCommunityPost(actorOf("tanaka"), { body: "あいことば" });
  await replyCommunityPost(actorOf("suzuki"), { threadId: id, body: "返信" });
  assert.equal((await listCommunityTimeline(actorOf("suzuki"), { q: "あいことば" })).total, 1);
  await deleteCommunityPost(actorOf("tanaka"), id);
  assert.equal((await listCommunityTimeline(actorOf("suzuki"), { q: "あいことば" })).total, 0);
  assert.equal((await listCommunityTimeline(actorOf("suzuki"), { q: "返信" })).total, 1);
});

test("自分が送った報告でも、報告を見る権限が無ければ対応できない", async () => {
  const { id } = await createCommunityPost(actorOf("tanaka"), { body: "本文" });
  const desk = actorOf("suzuki", { capabilities: new Set([...actorOf("suzuki").capabilities, "ticket.manage"]) });
  const { ticketId } = await reportCommunityPost(desk, id, "理由");
  assert.equal((await getTicket(desk, ticketId)).id, ticketId);
  await assert.rejects(assignTicket({ actor: desk, ticketId }), refused);
});

test("報告は、投稿の本文を申請へ写さないように、申請へ変換できない", async () => {
  const { id } = await createCommunityPost(actorOf("tanaka"), { body: "本文" });
  const { ticketId } = await reportCommunityPost(actorOf("suzuki"), id, "理由");
  await assert.rejects(convertTicket({ actor: actorOf("sato"), ticketId, targetWorkflow: "contribution" }), { status: 409 });
});

test("コミュニティを読めない人には、自分が送った報告も見せない", async () => {
  const { id } = await createCommunityPost(actorOf("tanaka"), { body: "本文" });
  const { ticketId } = await reportCommunityPost(actorOf("suzuki"), id, "理由");
  await assert.rejects(getTicket(only("suzuki", "ticket.read.own"), ticketId), { status: 404 });
  process.env.OSPO_FEATURES = "community=off";
  await assert.rejects(getTicket(actorOf("suzuki"), ticketId), { status: 404 });
  assert.equal((await getTicket(actorOf("sato"), ticketId)).id, ticketId);
});

test("プレビューでは読めるが、投稿できない", async () => {
  const { id } = await createCommunityPost(actorOf("tanaka"), { body: "こんにちは" });
  const preview = actorOf("tanaka", { stage: "preview" });
  assert.equal((await getCommunityThread(preview, id)).root.id, id);
  await assert.rejects(createCommunityPost(preview, { body: "x" }), { code: "preview_readonly" });
});

test("機能を切ると、すべての操作が 404 になる", async () => {
  const { id } = await createCommunityPost(actorOf("tanaka"), { body: "こんにちは" });
  process.env.OSPO_FEATURES = "community=off";
  await assert.rejects(listCommunityTimeline(actorOf("sato")), { status: 404 });
  await assert.rejects(getCommunityThread(actorOf("sato"), id), { status: 404 });
  await assert.rejects(moderateCommunityPost(actorOf("sato"), id, "hide"), { status: 404 });
});

test("通知には投稿の本文を入れない", async () => {
  const { id } = await createCommunityPost(actorOf("tanaka"), { body: "ひみつの本文 @suzuki" });
  await replyCommunityPost(actorOf("suzuki"), { threadId: id, body: "ひみつの返信" });
  await editCommunityPost(actorOf("tanaka"), id, { body: "ひみつの本文 @suzuki @takahashi" });
  await reportCommunityPost(actorOf("suzuki"), id, "ひみつの理由");
  const notices = await sql<{ body: string }>("select body from notifications");
  assert.equal(notices.length, 4);
  assert.equal(notices.some((item) => item.body.includes("ひみつ")), false);
});

test("コミュニティの報告は、管理者にも一度だけ通知され、メールの宛先にも入る", async () => {
  const { id } = await createCommunityPost(actorOf("tanaka"), { body: "x" });
  const { ticketId } = await reportCommunityPost(actorOf("suzuki"), id, "理由");
  for (const key of ["yamada", "sato"] as const) {
    const notices = (await listNotices(actorOf(key))).filter((item) => item.href === `/tickets/${ticketId}`);
    assert.equal(notices.length, 1, key);
  }
  assert.equal((await listNotices(actorOf("takahashi"))).some((item) => item.href === `/tickets/${ticketId}`), false);
  const mail = await recipientsFor({ capability: "community.reports.read", title: "x", body: "x" });
  assert.deepEqual(mail.map((item) => item.email).sort(), [DEMO_USERS.sato.email, DEMO_USERS.yamada.email].sort());
});

test("問い合わせに対応する権限だけの人には、報告があることだけが分かる", async () => {
  const { id } = await createCommunityPost(actorOf("tanaka"), { body: "ひみつの本文" });
  const { ticketId } = await reportCommunityPost(actorOf("suzuki"), id, "ひみつの理由");
  const handler = only("sato", "ticket.manage");
  const listed = (await listTickets(handler)).find((item) => item.id === ticketId);
  const opened = await getTicket(handler, ticketId);
  for (const ticket of [listed, opened]) {
    assert.deepEqual([ticket?.isReport, ticket?.contentHidden], [true, true]);
    const text = JSON.stringify(ticket);
    for (const secret of ["ひみつ", DEMO_USERS.suzuki.id, DEMO_USERS.suzuki.name]) assert.equal(text.includes(secret), false, secret);
  }
  await assert.rejects(assignTicket({ actor: handler, ticketId }), refused);
  for (const other of [only("sato", "ticket.read.all"), actorOf("tanaka")]) {
    await assert.rejects(getTicket(other, ticketId), { status: 404 });
  }
  const reader = only("takahashi", "community.reports.read");
  assert.deepEqual((await listTickets(reader)).map((item) => item.id), [ticketId]);
  await assert.rejects(assignTicket({ actor: reader, ticketId }), refused);
  assert.equal((await getTicket(actorOf("suzuki"), ticketId)).contentHidden, false);
  assert.equal((await assignTicket({ actor: actorOf("sato"), ticketId })).status, "in_progress");
  assert.equal((await getTicket(actorOf("yamada"), ticketId)).body.includes("ひみつの本文"), true);
});

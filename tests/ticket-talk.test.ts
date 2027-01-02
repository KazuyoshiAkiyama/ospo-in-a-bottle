// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { endForwarding, forwardTicket, ticketTalk, writeMessage } from "../src/server/ticket-talk";
import { createTicket, getTicket, listTickets } from "../src/server/tickets";
import { actorFromRow, findUserById } from "../src/server/users";
import { actorOf, resetDb } from "./helpers";

beforeEach(resetDb);

type User = Parameters<typeof actorOf>[0];
const refuses = (code: string) => (error: unknown) => error instanceof AppError && error.code === code;
const ask = () => createTicket({ actor: actorOf("tanaka"), title: "質問", body: "本文", relatedRepoUrl: "" });
const write = (user: User, ticketId: string, room: string, body = `${room}の話`) => writeMessage({ actor: actorOf(user), ticketId, room, body });
const rooms = async (user: User, id: string) => (await ticketTalk(actorOf(user), id)).rooms.map((item) => item.room);

test("回送先は、その1件だけを読み書きでき、2つの内部議論には届かない", async () => {
  const [sent, other] = [await ask(), await ask()];
  await assert.rejects(getTicket(actorOf("suzuki"), sent.id), refuses("not_found"));
  await forwardTicket({ actor: actorOf("sato"), ticketId: sent.id, userId: actorOf("suzuki").id, message: "見てください" });
  await write("sato", sent.id, "ospo_only", "OSPOだけの秘密");
  await write("sato", sent.id, "with_legal", "法務との秘密");

  assert.deepEqual((await listTickets(actorOf("suzuki"))).map((item) => item.id), [sent.id]);
  await assert.rejects(getTicket(actorOf("suzuki"), other.id), refuses("not_found"));
  await write("suzuki", sent.id, "recipients", "確認しました");
  const seen = await ticketTalk(actorOf("suzuki"), sent.id);
  assert.deepEqual(seen.rooms.map((item) => item.room), ["recipients"]);
  assert.equal(JSON.stringify(seen).includes("秘密"), false);
  for (const room of ["ospo_only", "with_legal"]) await assert.rejects(write("suzuki", sent.id, room), refuses("forbidden"));

  await endForwarding({ actor: actorOf("sato"), ticketId: sent.id, userId: actorOf("suzuki").id });
  await assert.rejects(getTicket(actorOf("suzuki"), sent.id), refuses("not_found"));
  await assert.rejects(write("suzuki", sent.id, "recipients"), refuses("not_found"));
});

test("内部議論は、OSPOだけのものと、OSPOと法務だけのものに分かれる", async () => {
  const { id } = await ask();
  await assert.rejects(getTicket(actorOf("takahashi"), id), refuses("not_found"));
  await write("sato", id, "ospo_only", "OSPOだけの話");
  await assert.rejects(getTicket(actorOf("takahashi"), id), refuses("not_found"));
  await write("sato", id, "with_legal", "法務への相談");
  assert.deepEqual(await rooms("takahashi", id), ["with_legal"]);
  assert.deepEqual(await rooms("sato", id), ["recipients", "with_legal", "ospo_only"]);
  await write("takahashi", id, "with_legal", "法務の答え");
  await assert.rejects(write("takahashi", id, "ospo_only"), refuses("forbidden"));
});

test("依頼者と管理者には内部議論が見えず、記録と通知に本文は残らない", async () => {
  const { id } = await ask();
  for (const room of ["ospo_only", "with_legal", "recipients"]) await write("sato", id, room, "外に出さない話");
  assert.deepEqual(await rooms("tanaka", id), []);
  assert.deepEqual(await rooms("yamada", id), ["recipients"]);
  for (const user of ["tanaka", "yamada"] as const) for (const room of ["ospo_only", "with_legal"]) await assert.rejects(write(user, id, room), refuses("forbidden"));
  for (const table of ["audit_events", "notifications", "domain_events"]) {
    assert.equal(JSON.stringify(await sql(`select * from ${table}`)).includes("外に出さない話"), false, table);
  }
});

test("回送できるのは対応する人だけで、依頼者本人には回送しない", async () => {
  const { id } = await ask();
  const forward = (user: User, to: User) => forwardTicket({ actor: actorOf(user), ticketId: id, userId: actorOf(to).id, message: "" });
  await assert.rejects(forward("tanaka", "suzuki"), refuses("forbidden"));
  await assert.rejects(forward("sato", "tanaka"), refuses("validation"));
  await forward("sato", "suzuki");
  await assert.rejects(forward("suzuki", "takahashi"), refuses("forbidden"));
});

test("OSPOの人が依頼者のときも、内部議論の書き込みは本人に知らせない", async () => {
  const { id } = await createTicket({ actor: actorOf("sato"), title: "satoの質問", body: "本文", relatedRepoUrl: "" });
  await sql("insert into user_role_assignments (user_id, role_id) values ($1, 'ospo') on conflict do nothing", [actorOf("suzuki").id]);
  const colleague = await actorFromRow((await findUserById(actorOf("suzuki").id))!, { authMode: "dev" });
  await writeMessage({ actor: colleague, ticketId: id, room: "with_legal", body: "相談" });
  const told = async (user: User) => (await sql("select id from notifications where title = '問い合わせに書き込みがありました' and (user_id = $1 or user_id is null)", [actorOf(user).id])).length;
  assert.deepEqual([await told("sato"), await told("takahashi")], [0, 1]);
});

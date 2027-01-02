// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { getApplication, transitionApplication } from "../src/server/applications";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { assignTicket, convertTicket, createTicket, listTickets, openTicketTargets } from "../src/server/tickets";
import { DEMO_USERS } from "../src/server/users";
import { actorOf, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

test("作った問い合わせは新規として一覧に出る", async () => {
  const created = await createTicket({
    actor: actorOf("tanaka"),
    title: "公開してよいか",
    body: "社内ツールの一部を切り出して公開したいです。",
    relatedRepoUrl: "https://example.com/desk-cli",
  });
  const rows = await listTickets(actorOf("tanaka"));
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.id, created.id);
  assert.equal(rows[0]?.status, "new");
  assert.equal(rows[0]?.statusLabel, "新規");
  const hidden = await listTickets(actorOf("suzuki"));
  assert.equal(hidden.length, 0);
});

test("OSPO が貢献申請へ変換すると依頼者の下書きになり、項目が引き継がれる", async () => {
  const ticket = await openedTicket();
  await assignTicket({ actor: actorOf("sato"), ticketId: ticket.id });
  const converted = await convertTicket({ actor: actorOf("sato"), ticketId: ticket.id, targetWorkflow: "contribution" });
  assert.equal(converted.result, "ok");
  assert.equal(converted.targetUrl, `/applications/${converted.draftId}`);
  const draft = await getApplication(actorOf("tanaka"), converted.draftId);
  assert.equal(draft.status, "draft");
  assert.equal(draft.applicant.id, DEMO_USERS.tanaka.id);
  assert.equal(draft.title, "公開してよいか");
  assert.deepEqual(draft.data.repositoryUrl, ["https://example.com/desk-cli"]);
  assert.equal(draft.data.description, "社内ツールの一部を切り出して公開したいです。");
  assert.equal(draft.sourceTicketId, ticket.id);
  const audit = await sql<{ actor_user_id: string }>(
    "select actor_user_id from audit_events where entity_type = 'application' and entity_id = $1 and action = 'create'",
    [converted.draftId],
  );
  assert.equal(audit[0]?.actor_user_id, DEMO_USERS.sato.id);
  const linked = await listTickets(actorOf("sato"));
  assert.equal(linked[0]?.status, "converted");
  assert.equal(linked[0]?.statusLabel, "申請へ変換済み");
  assert.equal(linked[0]?.convertedToId, converted.draftId);
  const events = await sql<{ n: number }>(
    "select count(*)::int as n from domain_events where event = 'TicketConvertedToApplication'",
  );
  assert.equal(Number(events[0]?.n), 1);
  const notice = await sql<{ href: string; user_id: string }>(
    "select href, user_id from notifications where title = '問い合わせを申請の下書きにしました'",
  );
  assert.equal(notice[0]?.user_id, DEMO_USERS.tanaka.id);
  assert.equal(notice[0]?.href, converted.targetUrl);
});

test("同じ変換を繰り返しても下書きは増えない", async () => {
  const ticket = await openedTicket();
  const first = await convertTicket({ actor: actorOf("sato"), ticketId: ticket.id, targetWorkflow: "contribution" });
  const second = await convertTicket({ actor: actorOf("sato"), ticketId: ticket.id, targetWorkflow: "contribution" });
  assert.equal(second.draftId, first.draftId);
  const drafts = await sql<{ n: number }>("select count(*)::int as n from applications");
  assert.equal(Number(drafts[0]?.n), 1);
  const events = await sql<{ n: number }>(
    "select count(*)::int as n from domain_events where event = 'TicketConvertedToApplication'",
  );
  assert.equal(Number(events[0]?.n), 1);
});

test("無効な変換先では状態が変わらない", async () => {
  const ticket = await openedTicket();
  await assert.rejects(
    () => convertTicket({ actor: actorOf("sato"), ticketId: ticket.id, targetWorkflow: "not_enabled" }),
    (error: unknown) => error instanceof AppError && error.status === 400 && error.code === "target_disabled",
  );
  const rows = await sql<{ status: string }>("select status from tickets where id = $1", [ticket.id]);
  assert.equal(rows[0]?.status, "in_progress");
  const drafts = await sql<{ n: number }>("select count(*)::int as n from applications");
  assert.equal(Number(drafts[0]?.n), 0);
});

test("申請者は変換できない", async () => {
  const ticket = await openedTicket();
  await assert.rejects(
    () => convertTicket({ actor: actorOf("tanaka"), ticketId: ticket.id, targetWorkflow: "contribution" }),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
  const rows = await sql<{ status: string }>("select status from tickets where id = $1", [ticket.id]);
  assert.equal(rows[0]?.status, "in_progress");
});

test("変換した下書きは通常の経路で進み、研修がないと提出できない", async () => {
  const ticket = await openedTicket();
  const converted = await convertTicket({ actor: actorOf("sato"), ticketId: ticket.id, targetWorkflow: "contribution" });
  const submitted = await transitionApplication({
    actor: actorOf("tanaka"),
    applicationId: converted.draftId,
    action: "submit",
    lockVersion: 1,
  });
  assert.equal(submitted.status, "manager_review");

  await sql("delete from training_records where user_id = $1", [DEMO_USERS.tanaka.id]);
  await sql("delete from qualifications where developer_id = $1", [DEMO_USERS.tanaka.id]);
  const again = await createTicket({
    actor: actorOf("tanaka"),
    title: "次の確認",
    body: "もう一件、上流へ出す前に確認したいです。",
    relatedRepoUrl: "https://example.com/queue-js",
  });
  const draft = await convertTicket({ actor: actorOf("sato"), ticketId: again.id, targetWorkflow: "contribution" });
  await assert.rejects(
    () => transitionApplication({ actor: actorOf("tanaka"), applicationId: draft.draftId, action: "submit", lockVersion: 1 }),
    (error: unknown) => error instanceof AppError && error.code === "training_required",
  );
  const status = await sql<{ status: string }>("select status from applications where id = $1", [draft.draftId]);
  assert.equal(status[0]?.status, "draft");
});

async function openedTicket(): Promise<{ id: string }> {
  const created = await createTicket({
    actor: actorOf("tanaka"),
    title: "公開してよいか",
    body: "社内ツールの一部を切り出して公開したいです。",
    relatedRepoUrl: "https://example.com/desk-cli",
  });
  await assignTicket({ actor: actorOf("sato"), ticketId: created.id });
  return created;
}

test("イベントを切ると、問い合わせをイベントの申請へ変換できず、変換先にも出ない", async () => {
  const ticket = await openedTicket();
  process.env.OSPO_MODULES = "events=off";
  try {
    for (const targetWorkflow of ["event_attendance", "sponsorship"] as const) {
      await assert.rejects(convertTicket({ actor: actorOf("sato"), ticketId: ticket.id, targetWorkflow }), { code: "not_found" });
    }
    assert.deepEqual(openTicketTargets(), ["contribution", "publication", "project_review", "contributor_qualification"]);
    process.env.OSPO_MODULES = "events=off,requests=off";
    assert.deepEqual(openTicketTargets(), []);
  } finally {
    delete process.env.OSPO_MODULES;
  }
});

test("長すぎるURLの問い合わせは、プロジェクトの審査へ変換しない", async () => {
  const ticket = await createTicket({ actor: actorOf("tanaka"), title: "長いURL", body: "確認したいです。", relatedRepoUrl: `https://example.com/${"/".repeat(200_000)}x` });
  await assignTicket({ actor: actorOf("sato"), ticketId: ticket.id });
  await assert.rejects(convertTicket({ actor: actorOf("sato"), ticketId: ticket.id, targetWorkflow: "project_review" }), /長すぎます/);
});

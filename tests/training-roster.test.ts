// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { beforeEach, test } from "node:test";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import {
  exportTrainingRoster,
  importTrainingCsv,
  listTrainingRoster,
  recordTraining,
  tokyoToday,
} from "../src/server/training";
import { DEMO_USERS, PORTAL_ADMIN_NAME } from "../src/server/users";
import { actorOf, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

test("研修一覧は検索、状態、部署、ページ送り、登録、CSV入出力に対応する", async () => {
  const operatorId = randomUUID();
  await sql(
    `insert into users (id, email, name, role, department) values ($1, 'operator@example.com', $2, 'admin', '')`,
    [operatorId, PORTAL_ADMIN_NAME],
  );
  await sql("insert into user_role_assignments (user_id, role_id) values ($1, 'admin')", [operatorId]);

  const ids: string[] = [];
  for (let index = 0; index < 30; index += 1) {
    const id = randomUUID();
    ids.push(id);
    const department = index % 2 === 0 ? "開発部" : "営業部";
    await sql(
      `insert into users (id, email, name, role, department) values ($1, $2, $3, 'developer', $4)`,
      [id, `person${String(index).padStart(2, "0")}@example.com`, `Person ${String(index).padStart(2, "0")}`, department],
    );
    await sql("insert into user_role_assignments (user_id, role_id) values ($1, 'developer')", [id]);
  }

  const today = tokyoToday();
  await sql("delete from training_records where user_id = $1", [ids[0]]);
  await recordTraining({ actor: actorOf("sato"), userIds: [ids[1]], completedOn: "2020-01-01" });

  const first = await listTrainingRoster(actorOf("sato"), { page: 1 });
  assert.equal(first.pageSize, 25);
  assert.equal(first.rows.length, 25);
  assert.equal(first.summary.targeted >= 35, true);
  assert.equal(first.rows.some((row) => row.name === PORTAL_ADMIN_NAME || row.name.includes("マフマフ")), false);
  assert.equal(first.summary.completed + first.summary.incomplete + first.summary.expired, first.summary.targeted);

  const second = await listTrainingRoster(actorOf("sato"), { page: 2 });
  assert.equal(second.page, 2);
  assert.equal(second.rows.length, first.summary.targeted - 25);
  assert.equal(second.total, first.total);

  const searched = await listTrainingRoster(actorOf("sato"), { q: "person07@example.com" });
  assert.equal(searched.total, 1);
  assert.equal(searched.rows[0]?.email, "person07@example.com");
  const byName = await listTrainingRoster(actorOf("sato"), { q: "Person 07" });
  assert.equal(byName.total, 1);
  const byDepartment = await listTrainingRoster(actorOf("sato"), { q: "営業部", pageSize: 25 });
  assert.equal(byDepartment.total, 15);

  const sales = await listTrainingRoster(actorOf("sato"), { department: "営業部", pageSize: 25 });
  assert.equal(sales.rows.every((row) => row.department === "営業部"), true);
  assert.equal(sales.total, 15);

  const missing = await listTrainingRoster(actorOf("sato"), { status: "missing" });
  assert.equal(missing.rows.every((row) => row.status === "missing"), true);
  assert.equal(missing.rows.some((row) => row.id === ids[0]), true);

  const expired = await listTrainingRoster(actorOf("sato"), { status: "expired" });
  assert.equal(expired.rows.some((row) => row.id === ids[1]), true);

  await recordTraining({ actor: actorOf("yamada"), userIds: [ids[0]], completedOn: today });
  const updated = await listTrainingRoster(actorOf("sato"), { q: "person00@example.com" });
  assert.equal(updated.rows[0]?.status, "satisfied");
  assert.equal(updated.rows[0]?.completedOn, today);

  const csv = `email,completed_on,note\nperson02@example.com,${today},bulk\nperson03@example.com,${today},\n`;
  const imported = await importTrainingCsv({ actor: actorOf("sato"), bytes: new TextEncoder().encode(csv) });
  assert.equal(imported.count, 2);
  const afterImport = await listTrainingRoster(actorOf("sato"), { q: "person02@example.com" });
  assert.equal(afterImport.rows[0]?.status, "satisfied");

  const exported = await exportTrainingRoster(actorOf("sato"), { status: "missing" });
  assert.equal(exported.includes("person00@example.com"), false);
  assert.equal(exported.split("\n").length > 2, true);
  assert.equal(exported.includes(PORTAL_ADMIN_NAME), false);

  await assert.rejects(
    () => listTrainingRoster(actorOf("tanaka")),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
  await assert.rejects(
    () => importTrainingCsv({ actor: actorOf("sato"), bytes: new TextEncoder().encode("email,completed_on\nmissing@example.com,2026-04-01\n") }),
    (error: unknown) => error instanceof AppError && error.status === 400,
  );
  const still = await listTrainingRoster(actorOf("sato"), { q: "person04@example.com" });
  assert.equal(still.rows[0]?.status, "missing");
});

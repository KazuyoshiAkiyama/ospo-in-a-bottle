// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { beforeEach, test } from "node:test";
import { createManualAmount, listAmounts, listImports } from "../src/server/amounts";
import { createApplication, getApplication, listApplications, listInbox, transitionApplication } from "../src/server/applications";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { getSettings, updateSettings } from "../src/server/settings";
import { loginWithPassword } from "../src/server/session";
import { hashPassword } from "../src/server/passwords";
import { actorOf, fiscalYearNow, publication, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

test("申請者は他人の申請を見えず、承認もできない", async () => {
  const year = await fiscalYearNow();
  const otherId = randomUUID();
  await sql(
    `insert into users (id, email, name, role, department) values ($1, 'other@example.com', '他の開発者', 'developer', '開発部')`,
    [otherId],
  );
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: year,
    data: publication(),
    submit: true,
  });
  const other = { ...actorOf("tanaka"), id: otherId, email: "other@example.com", name: "他の開発者" };
  const visible = await listApplications(other);
  assert.equal(visible.length, 0);
  await assert.rejects(
    () => getApplication(other, id),
    (error: unknown) => error instanceof AppError && error.code === "forbidden",
  );
  const detail = await getApplication(actorOf("tanaka"), id);
  await assert.rejects(
    () =>
      transitionApplication({
        actor: actorOf("tanaka"),
        applicationId: id,
        action: "approve",
        lockVersion: detail.lockVersion,
      }),
    (error: unknown) => error instanceof AppError && error.code === "forbidden",
  );
});

test("担当でない上長と、前の段階の OSPO は承認できない", async () => {
  const year = await fiscalYearNow();
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: year,
    data: publication(),
    submit: true,
  });
  const detail = await getApplication(actorOf("suzuki"), id);
  const otherManager = randomUUID();
  await sql(
    `insert into users (id, email, name, role, department) values ($1, 'boss@example.com', '別の上長', 'manager', '開発部')`,
    [otherManager],
  );
  await assert.rejects(
    () =>
      transitionApplication({
        actor: { ...actorOf("suzuki"), id: otherManager, email: "boss@example.com", name: "別の上長" },
        applicationId: id,
        action: "approve",
        lockVersion: detail.lockVersion,
      }),
    (error: unknown) => error instanceof AppError && error.code === "forbidden",
  );
  await assert.rejects(
    () =>
      transitionApplication({
        actor: actorOf("sato"),
        applicationId: id,
        action: "approve",
        lockVersion: detail.lockVersion,
      }),
    (error: unknown) => error instanceof AppError && error.code === "forbidden",
  );
  await transitionApplication({
    actor: actorOf("yamada"),
    applicationId: id,
    action: "approve",
    lockVersion: detail.lockVersion,
    comment: "管理者が代理で承認",
  });
  assert.equal((await getApplication(actorOf("sato"), id)).status, "ospo_review");
});

test("金額の登録は OSPO と管理者だけができる", async () => {
  const year = await fiscalYearNow();
  await assert.rejects(
    () =>
      createManualAmount(actorOf("tanaka"), {
        fiscalYear: year,
        category: "sponsor",
        title: "勉強会",
        amountJpy: 1000,
        occurredOn: `${year}-05-01`,
      }),
    (error: unknown) => error instanceof AppError && error.code === "forbidden",
  );
  const created = await createManualAmount(actorOf("sato"), {
    fiscalYear: year,
    category: "exhibit",
    title: "展示",
    amountJpy: 2000,
    occurredOn: `${year}-05-02`,
  });
  assert.ok(created.id);
});

test("金額一覧は OSPO と管理者だけが読める", async () => {
  const year = await fiscalYearNow();
  await createManualAmount(actorOf("sato"), {
    fiscalYear: year,
    category: "sponsor",
    title: "権限確認の協賛",
    amountJpy: 1500,
    occurredOn: `${year}-05-03`,
  });
  for (const role of ["tanaka", "suzuki", "takahashi"] as const) {
    await assert.rejects(
      () => listAmounts(actorOf(role), {}),
      (error: unknown) => error instanceof AppError && error.status === 403 && error.code === "forbidden",
    );
    await assert.rejects(
      () => listImports(actorOf(role)),
      (error: unknown) => error instanceof AppError && error.status === 403 && error.code === "forbidden",
    );
  }
  const ospo = await listAmounts(actorOf("sato"), {});
  const admin = await listAmounts(actorOf("yamada"), {});
  assert.equal(ospo.items.some((item) => item.title === "権限確認の協賛"), true);
  assert.equal(admin.items.some((item) => item.title === "権限確認の協賛"), true);
  assert.equal((await listImports(actorOf("sato"))).length >= 0, true);
  assert.equal((await listImports(actorOf("yamada"))).length >= 0, true);
});

test("デモ利用者はパスワードで入れる", async () => {
  const actor = await loginWithPassword("tanaka@example.com", "demo");
  assert.equal(actor.role, "developer");
  assert.equal(actor.name, "Misaki Tanaka");
  await assert.rejects(
    () => loginWithPassword("tanaka@example.com", "wrong"),
    (error: unknown) => error instanceof AppError && error.code === "login",
  );
  assert.equal(hashPassword("demo", 1024).startsWith("scrypt$"), true);
});

test("上長の一覧でも、絞り込みと検索は自分の申請に効く", async () => {
  const fiscalYear = await fiscalYearNow();
  const own = await createApplication({ actor: actorOf("suzuki"), type: "publication", fiscalYear, data: publication({ title: "上長の下書き" }), submit: false });
  const team = await createApplication({ actor: actorOf("tanaka"), type: "publication", fiscalYear, data: publication({ title: "担当する申請" }), submit: true });
  await sql("update applications set manager_id = $2 where id = $1", [own.id, actorOf("yamada").id]);
  const ids = async (filters: Parameters<typeof listApplications>[1]) => (await listApplications(actorOf("suzuki"), filters)).map((item) => item.id).sort();
  assert.deepEqual(await ids({}), [own.id, team.id].sort());
  assert.deepEqual(await ids({ status: "manager_review" }), [team.id]);
  assert.deepEqual(await ids({ status: "draft" }), [own.id]);
  assert.deepEqual(await ids({ q: "担当する" }), [team.id]);
  assert.deepEqual(await ids({ fiscalYear: fiscalYear - 1 }), []);
});

test("承認待ちの一覧は承認できる申請だけを返し、絞り込みが効く", async () => {
  const submitted = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: await fiscalYearNow(),
    data: publication(),
    submit: true,
  });
  await createApplication({ actor: actorOf("suzuki"), type: "publication", fiscalYear: await fiscalYearNow(), data: publication(), submit: false });
  const waiting = async (user: Parameters<typeof actorOf>[0], q?: string) =>
    (await listApplications(actorOf(user), { review: true, q })).map((item) => item.id);
  assert.deepEqual(await waiting("suzuki"), [submitted.id]);
  assert.deepEqual(await waiting("suzuki", "desk-cli"), [submitted.id]);
  assert.deepEqual(await waiting("suzuki", "見つからない語"), []);
  assert.deepEqual(await waiting("tanaka"), []);
  assert.deepEqual(await waiting("takahashi"), []);
});

test("自分の申請は承認待ちに数えない", async () => {
  await updateSettings({ ...(await getSettings()), demoMode: false });
  await createApplication({ actor: actorOf("sato"), type: "publication", fiscalYear: await fiscalYearNow(), data: publication(), submit: false });
  await sql("update applications set status = 'ospo_review'");
  for (const list of [await listApplications(actorOf("sato"), { review: true }), await listInbox(actorOf("sato"))]) assert.deepEqual(list, []);
  assert.equal((await listInbox(actorOf("yamada"))).length, 1);
});

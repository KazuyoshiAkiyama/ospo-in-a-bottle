// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { AppError } from "../src/server/errors";
import { recommendEvent, publishEvent } from "../src/server/events";
import { listProjects, registerProject, decideProjectTier } from "../src/server/prereview";
import { exportTrainingRoster, listTraining, listTrainingRoster, recordTraining } from "../src/server/training";
import { actorOf, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

test("一般ユーザーはプロジェクトを申請でき、判断はできない", async () => {
  const created = await registerProject({
    actor: actorOf("tanaka"),
    name: "applicant-lib",
    repoUrl: "https://example.com/applicant-lib",
  });
  const own = await listProjects(actorOf("tanaka"));
  assert.equal(own.some((item) => item.id === created.id && item.status === "candidate"), true);
  const manager = await listProjects(actorOf("suzuki"));
  assert.equal(manager.some((item) => item.id === created.id), false);
  await assert.rejects(
    () => decideProjectTier({ actor: actorOf("suzuki"), projectId: created.id, tier: "preapproved" }),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
  await decideProjectTier({ actor: actorOf("sato"), projectId: created.id, tier: "preapproved" });
  const visible = await listProjects(actorOf("suzuki"));
  assert.equal(visible.some((item) => item.id === created.id), true);
});

test("一般ユーザーは自分の研修だけ見え、名簿と書き出しはできない", async () => {
  const own = await listTraining(actorOf("tanaka"));
  assert.equal(own.every((row) => row.userId === actorOf("tanaka").id), true);
  await assert.rejects(
    () => listTrainingRoster(actorOf("tanaka")),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
  await assert.rejects(
    () => exportTrainingRoster(actorOf("tanaka")),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
  await assert.rejects(
    () => recordTraining({ actor: actorOf("tanaka"), userIds: [actorOf("tanaka").id], completedOn: "2026-04-01" }),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
});

test("上長もイベント登録を申請でき、公開は OSPO だけ", async () => {
  const created = await recommendEvent({
    actor: actorOf("suzuki"),
    title: "上長からの申請",
    url: "https://example.com/manager-event",
  });
  await assert.rejects(
    () => publishEvent({ actor: actorOf("suzuki"), eventId: created.id }),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
  await publishEvent({ actor: actorOf("sato"), eventId: created.id });
});

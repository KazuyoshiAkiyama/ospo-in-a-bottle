// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { demoPreview } from "../src/demo/notice";
import { createInitialDemoState } from "../src/demo/seed";
import { transitioned } from "../src/demo/store";
import { createApplication, getApplication, listInbox, previewRoute, saveApplication, transitionApplication } from "../src/server/applications";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { getSettings, updateSettings } from "../src/server/settings";
import type { Actor } from "../src/server/types";
import { actorOf, fiscalYearNow, resetDb } from "./helpers";

beforeEach(resetDb);

const ready = (overrides: Record<string, unknown> = {}) => ({
  title: "Example Foundationに入る", communityName: "Example Foundation", communityUrl: "https://example.org/join", purpose: "会合で意見を出します。",
  noFee: true, noCompanyAgreement: true, personalCapacity: true, confidentialClear: true, ...overrides,
});
const tanaka = () => actorOf("tanaka");
const preview = async (data: Record<string, unknown>, actor = tanaka()) => previewRoute({ actor, type: "community_membership", data });
const submit = async (data = ready(), actor: Actor = tanaka()) => createApplication({ actor, type: "community_membership", fiscalYear: await fiscalYearNow(), submit: true, data });
const open = (id: string) => getApplication(actorOf("yamada"), id);
const decide = async (who: Parameters<typeof actorOf>[0], applicationId: string, action: "approve" | "send_back" | "submit", comment = "") =>
  transitionApplication({ actor: actorOf(who), applicationId, action, comment, lockVersion: (await open(applicationId)).lockVersion });

test("条件がそろった参加は承認なしで成立し、OSPOに知らせ、条件を監査に残す", async () => {
  assert.equal((await preview(ready())).judgment.allowed, true);
  const { id } = await submit();
  const done = await open(id);
  assert.deepEqual([done.status, done.route], ["completed", "申請 → 完了（届け出）"]);
  assert.equal((await sql("select 1 from notifications where title like '届け出が成立しました%' and capability = 'note.manage'")).length, 1);
  const [event] = await sql<{ payload: { notice: { allowed: boolean; conditions: { key: string; ok: boolean }[] } } }>("select payload from audit_events where entity_id = $1 and action = 'submit'", [id]);
  assert.deepEqual(event.payload.notice.conditions, ["address", "fee", "agreement", "position", "confidential"].map((key) => ({ key, ok: true })));
});

for (const [field, key, route] of [
  ["noFee", "fee", "申請 → 上長 → OSPO → 完了"],
  ["personalCapacity", "position", "申請 → 上長 → OSPO → 完了"],
  ["confidentialClear", "confidential", "申請 → 上長 → OSPO → 完了"],
  ["noCompanyAgreement", "agreement", "申請 → 上長 → OSPO → 法務 → 完了"],
]) {
  test(`${field} を確認していない参加は承認へ進む`, async () => {
    const shown = await preview(ready({ [field]: false }));
    assert.deepEqual(shown.judgment.conditions.filter((item) => !item.ok).map((item) => item.key), [key]);
    const { id } = await submit(ready({ [field]: false }));
    const waiting = await open(id);
    assert.deepEqual([waiting.status, waiting.route, shown.policy.legalRequired], ["manager_review", route, field === "noCompanyAgreement"]);
  });
}

test("契約を伴う参加は上長、OSPO、法務の順に承認し、ほかのロールは承認できない", async () => {
  const { id } = await submit(ready({ noCompanyAgreement: false }));
  for (const [who, next] of [["suzuki", "ospo_review"], ["sato", "legal_review"], ["takahashi", "completed"]] as const) {
    assert.equal((await listInbox(actorOf(who))).some((item) => item.id === id), true, who);
    await assert.rejects(decide("tanaka", id, "approve"), (error: unknown) => error instanceof AppError && error.status === 403);
    await decide(who, id, "approve");
    assert.equal((await open(id)).status, next);
  }
});

test("差し戻しの間は、URLを変えた新しい参加も承認へ進み、直した内容で法務の要否を決め直す", async () => {
  const { id } = await submit(ready({ noCompanyAgreement: false }));
  await decide("suzuki", id, "send_back", "契約がありますか");
  for (const communityUrl of ["https://example.org/join", "https://example.org/membership", "https://example.net/"]) {
    assert.deepEqual((await preview(ready({ communityUrl }))).judgment.conditions.filter((item) => !item.ok).map((item) => item.key), ["returned"]);
  }
  assert.equal((await preview(ready(), actorOf("suzuki"))).judgment.allowed, true);
  await saveApplication({ actor: tanaka(), applicationId: id, fiscalYear: await fiscalYearNow(), data: ready(), lockVersion: (await open(id)).lockVersion });
  await decide("tanaka", id, "submit");
  const again = await open(id);
  assert.deepEqual([again.status, again.route], ["manager_review", "申請 → 上長 → OSPO → 完了"]);
});

test("URLでない値では、届け出として成立しない", async () => {
  for (const communityUrl of ["x", "https://", "javascript:alert(1)"]) {
    assert.deepEqual((await preview(ready({ communityUrl }))).judgment.conditions.filter((item) => !item.ok).map((item) => item.key), ["address"]);
  }
});

test("届け出の設定を切ると必ず承認へ進み、URLのない申請と長すぎるURLは断る", async () => {
  await assert.rejects(submit(ready({ communityUrl: "" })), AppError);
  await assert.rejects(preview(ready({ communityUrl: `https://example.org/${"a".repeat(2000)}` })), AppError);
  const settings = await getSettings();
  await updateSettings({ ...settings, prereview: { ...settings.prereview, fastRouteEnabled: false } });
  assert.equal((await open((await submit()).id)).status, "manager_review");
});

test("イベントの機能を切っても、コミュニティへの参加は申請できる", async () => {
  process.env.OSPO_MODULES = "events=off";
  try {
    assert.equal((await open((await submit()).id)).status, "completed");
  } finally {
    delete process.env.OSPO_MODULES;
  }
});

test("デモも同じ条件で判定し、契約を伴う参加は法務の承認で完了する", () => {
  const state = createInitialDemoState();
  state.applications = state.applications.filter((item) => item.type !== "community_membership");
  const actor = { ...state.users[0], capabilities: new Set(["note.create"] as const) };
  assert.equal(demoPreview(state, actor, "community_membership", ready()).judgment.allowed, true);
  const data = ready({ noCompanyAgreement: false }) as Record<string, string | boolean>;
  assert.equal(demoPreview(state, actor, "community_membership", data).policy.legalRequired, true);
  let item = { ...createInitialDemoState().applications.find((entry) => entry.type === "community_membership")!, status: "draft" as const, policy: { managerRequired: true, legalRequired: false }, data };
  const seen = (["submit", "approve", "approve", "approve"] as const).map((action) => (item = transitioned(state, actor, item, action, "", "") as typeof item).status as string);
  assert.deepEqual(seen, ["manager_review", "ospo_review", "legal_review", "completed"]);
});

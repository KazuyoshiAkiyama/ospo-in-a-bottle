// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, test } from "node:test";
import { demoPreview } from "../src/demo/notice";
import { createInitialDemoState } from "../src/demo/seed";
import { transitioned } from "../src/demo/store";
import { createApplication, getApplication, listApplications, listInbox, previewRoute, renewApplication, saveApplication, transitionApplication } from "../src/server/applications";
import { verifyAuditChain } from "../src/server/audit";
import { loadForm, loadWorkflow } from "../src/server/config";
import { readAllConfig } from "../src/server/config-check";
import { loadExportRecords } from "../src/server/export";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { noticeGaps } from "../src/server/notice-route";
import { convertContributionNote, decideProjectTier, markProjectForRereview, registerProject, applyQualification, transitionQualification, type ProjectTier } from "../src/server/prereview";
import { getSettings, updateSettings } from "../src/server/settings";
import { tokyoToday } from "../src/server/training";
import { revokeRecord } from "../src/server/training-courses";
import { DEMO_USERS } from "../src/server/users";
import { findTransition, routeSummary } from "../src/server/workflow";
import { coversUrl, reachesUrl, repositoryKey } from "../src/shared/notice";
import type { Actor, Policy } from "../src/server/types";
import { actorOf, contribution, fiscalYearNow, grantBlanket, resetDb } from "./helpers";

const REPO = "https://example.com/queue-js";
const tanaka = () => actorOf("tanaka");
const ready = (overrides: Record<string, unknown> = {}) => contribution({ repositoryUrl: REPO, withinScope: true, ...overrides });
const refuses = (code: string, status?: number) => (error: unknown) => error instanceof AppError && error.code === code && (!status || error.status === status);

let projectId = "";

beforeEach(async () => {
  await resetDb();
  projectId = await project(REPO, "preapproved");
  const applied = await applyQualification({ actor: tanaka() });
  const consented = await transitionQualification({ actor: actorOf("suzuki"), qualificationId: applied.id, action: "approve", lockVersion: applied.lockVersion });
  await transitionQualification({ actor: actorOf("sato"), qualificationId: applied.id, action: "approve", lockVersion: consented.lockVersion });
  await grantBlanket(tanaka(), REPO);
});

async function project(repoUrl: string, tier: ProjectTier): Promise<string> {
  const { id } = await registerProject({ actor: actorOf("sato"), name: repoUrl, repoUrl });
  await decideProjectTier({ actor: actorOf("sato"), projectId: id, tier, prohibitionReason: "提出は禁止です。" });
  return id;
}

async function submit(data: Record<string, unknown> = ready(), actor: Actor = tanaka()) {
  const { id } = await createApplication({ actor, type: "contribution", fiscalYear: await fiscalYearNow(), submit: true, data });
  return getApplication(actorOf("yamada"), id);
}

async function lacking(data: Record<string, unknown>, actor: Actor = tanaka()): Promise<string[]> {
  const keys = (await previewRoute({ actor, type: "contribution", data })).judgment.conditions.filter((item) => !item.ok).map((item) => item.key);
  return keys.includes("project") ? keys.filter((key) => key !== "blanket") : keys;
}

test("条件がそろうと承認なしで成立し、OSPOへ通知し、満たした条件を監査に残す", async () => {
  const preview = await previewRoute({ actor: tanaka(), type: "contribution", data: ready() });
  assert.equal(preview.judgment.allowed, true);
  const before = await sql("select 1 from notifications where title in ('承認のお願い', 'OSPO審査のお願い')");
  const done = await submit();
  assert.deepEqual([done.status, done.route, done.steps.map((step) => step.key)], ["completed", "申請 → 完了（届け出）", ["start", "completed"]]);
  assert.deepEqual(done.notice?.conditions, preview.judgment.conditions);
  assert.equal((await sql("select 1 from notifications where title in ('承認のお願い', 'OSPO審査のお願い')")).length, before.length);
  assert.equal((await sql("select 1 from notifications where title like '届け出が成立しました%' and capability = 'note.manage'")).length, 1);
  const [event] = await sql<{ payload: { notice: { allowed: boolean; conditions: { key: string }[] } } }>("select payload from audit_events where entity_id = $1 and action = 'submit'", [done.id]);
  assert.equal(event.payload.notice.allowed, true);
  assert.deepEqual(event.payload.notice.conditions.map((item) => item.key), ["project", "scope", "qualification", "blanket", "training", "cla", "confidential"]);
  assert.equal((await verifyAuditChain()).ok, true);
});

const unmet: [string, string, () => Promise<Record<string, unknown>>][] = [
  ["範囲外", "scope", async () => ready({ withinScope: false })],
  ["CLA未確認", "cla", async () => ready({ claDcoConfirmed: false })],
  ["社外秘未確認", "confidential", async () => ready({ confidentialClear: false })],
  ["URLなし", "project", async () => ready({ repositoryUrl: "" })],
  ["未登録", "project", async () => ready({ repositoryUrl: "https://example.com/unknown" })],
  ["個別審査", "project", async () => (await project("https://example.com/one", "individual"), ready({ repositoryUrl: "https://example.com/one" }))],
  ["再審査", "project", async () => (await markProjectForRereview({ actor: actorOf("sato"), projectId, reason: "変更" }), ready())],
  ["審査の期限切れ", "project", async () => (await sql("update projects set expires_at = '2020-01-01T03:00:00.000Z'"), ready())],
  ["別リポジトリのPR", "project", async () => ready({ pullRequestUrl: "https://example.com/other/pull/1" })],
  ["資格なし", "qualification", async () => (await sql("update qualifications set status = 'suspended'").catch(() => sql("update qualifications set expires_at = '2020-01-01T03:00:00.000Z'")), ready())],
  ["研修の期限切れ", "training", async () => (await sql("update training_records set expires_on = '2020-01-01'"), ready())],
];
for (const [name, key, arrange] of unmet) {
  test(`${name}なら、不足を示して通常の承認へ進む`, async () => {
    const data = await arrange();
    assert.deepEqual(await lacking(data), [key]);
    const sent = await submit(data);
    assert.deepEqual([sent.status, sent.notice], ["manager_review", null]);
  });
}

test("審査の期限当日は成立する", async () => {
  await sql("update projects set expires_at = $1", [`${tokyoToday()}T03:00:00.000Z`]);
  assert.equal((await submit()).status, "completed");
});

test("届け出の権限がない人と、代理の提出は簡略化しない", async () => {
  const without = { ...tanaka(), capabilities: new Set([...tanaka().capabilities].filter((item) => item !== "note.create")) };
  assert.deepEqual(await lacking(ready(), without), ["permission"]);
  assert.equal((await submit(ready(), without)).status, "manager_review");
  const { id } = await createApplication({ actor: tanaka(), type: "contribution", fiscalYear: await fiscalYearNow(), submit: false, data: ready() });
  await transitionApplication({ actor: actorOf("yamada"), applicationId: id, action: "submit", lockVersion: 1 });
  assert.equal((await getApplication(tanaka(), id)).status, "manager_review");
});

test("必須の研修がなければ研修を問わず、設定を切ると判定しない", async () => {
  await sql("update training_courses set required = 0");
  await sql("delete from training_records");
  assert.equal((await previewRoute({ actor: tanaka(), type: "contribution", data: ready() })).judgment.conditions.some((item) => item.key === "training"), false);
  assert.equal((await submit()).status, "completed");
  const settings = await getSettings();
  await updateSettings({ ...settings, prereview: { ...settings.prereview, fastRouteEnabled: false } });
  assert.equal((await previewRoute({ actor: tanaka(), type: "contribution", data: ready() })).judgment.offered, false);
  assert.equal((await submit()).status, "manager_review");
});

test("差し戻された申請は、条件をそろえても承認を飛ばさない", async () => {
  const sent = await submit(ready({ withinScope: false }));
  await transitionApplication({ actor: actorOf("suzuki"), applicationId: sent.id, action: "send_back", comment: "範囲を確認", lockVersion: sent.lockVersion });
  await sql("update application_versions set data = $1::jsonb where application_id = $2 and version_number = 2", [JSON.stringify(ready({ repositoryUrl: [REPO] })), sent.id]);
  const preview = await previewRoute({ actor: tanaka(), applicationId: sent.id, data: ready() });
  assert.deepEqual([preview.judgment.allowed, preview.judgment.sentBack], [false, true]);
  const back = await getApplication(tanaka(), sent.id);
  await transitionApplication({ actor: tanaka(), applicationId: sent.id, action: "submit", lockVersion: back.lockVersion });
  assert.equal((await getApplication(tanaka(), sent.id)).status, "manager_review");
});

test("OSPOは成立した届け出を理由付きで差し戻せ、承認後は差し戻せない", async () => {
  const done = await submit();
  const act = (user: Parameters<typeof actorOf>[0], action: "send_back" | "submit" | "approve", lockVersion: number, comment = "") =>
    transitionApplication({ actor: actorOf(user), applicationId: done.id, action, comment, lockVersion });
  await assert.rejects(act("suzuki", "send_back", done.lockVersion, "理由"), refuses("forbidden", 403));
  await assert.rejects(act("sato", "send_back", done.lockVersion), refuses("comment_required"));
  await act("sato", "send_back", done.lockVersion, "範囲外の変更が含まれています");
  await act("tanaka", "submit", done.lockVersion + 1);
  await act("suzuki", "approve", done.lockVersion + 2);
  await act("sato", "approve", done.lockVersion + 3);
  const approved = await getApplication(actorOf("sato"), done.id);
  assert.deepEqual([approved.status, approved.notice, approved.actions], ["completed", null, []]);
  assert.match(approved.route, /OSPO/);
});

test("以前の届け出を通常申請へ切り替えた下書きは、すぐには成立しない", async () => {
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  await sql("insert into contribution_notifications (id, developer_id, project_id, content, status, fiscal_year) values ($1, $2, $3, '届け出', 'notified', 2026)", [id, DEMO_USERS.tanaka.id, projectId]);
  const note = await convertContributionNote({ actor: actorOf("sato"), noteId: id, lockVersion: 1 });
  await sql("update application_versions set data = $1::jsonb where application_id = $2", [JSON.stringify(ready({ repositoryUrl: [REPO] })), note.fallbackApplicationId]);
  await transitionApplication({ actor: tanaka(), applicationId: note.fallbackApplicationId!, action: "submit", lockVersion: 1 });
  assert.equal((await getApplication(tanaka(), note.fallbackApplicationId!)).status, "manager_review");
});

test("届け出が成立するときは、上長がいなくても提出できる", async () => {
  await sql("update users set manager_id = id where id = $1", [DEMO_USERS.tanaka.id]);
  const alone = { ...tanaka(), managerId: tanaka().id };
  assert.equal((await submit(ready(), alone)).status, "completed");
  await assert.rejects(submit(ready({ withinScope: false }), alone), refuses("manager_required"));
});

test("以前の定義で作った下書きは、これまでの承認へ進む", async () => {
  const { id } = await createApplication({ actor: tanaka(), type: "contribution", fiscalYear: await fiscalYearNow(), submit: false, data: ready() });
  const workflow = loadWorkflow("contribution");
  const old = { ...workflow, version: 2, transitions: workflow.transitions.filter((item) => !item.guard.startsWith("notice")) };
  await sql("update applications set workflow_snapshot = $1::jsonb where id = $2", [JSON.stringify(old), id]);
  assert.equal((await previewRoute({ actor: tanaka(), applicationId: id, data: ready() })).judgment.offered, false);
  await transitionApplication({ actor: tanaka(), applicationId: id, action: "submit", lockVersion: 1 });
  assert.equal((await getApplication(tanaka(), id)).status, "manager_review");
  assert.deepEqual(noticeGaps(old, loadForm(workflow.form)), ["a transition with guard: noticeAllowed", "a transition with guard: noticeFiled"]);
  assert.deepEqual(noticeGaps(workflow, loadForm(workflow.form)), []);
});

test("どの設定の組み合わせでも、提出の遷移は1つに決まる", () => {
  const workflow = loadWorkflow("contribution");
  for (const managerRequired of [true, false]) {
    for (const legalRequired of [true, false]) {
      for (const notice of [undefined, "allowed", "withheld"] as Policy["notice"][]) {
        const policy = { managerRequired, legalRequired, notice };
        assert.equal(findTransition(workflow, "draft", "submit", policy).to, notice === "allowed" ? "completed" : managerRequired ? "manager_review" : "ospo_review");
        assert.notEqual(findTransition(workflow, "returned", "submit", policy).to, "completed");
      }
    }
  }
  assert.equal(routeSummary({ managerRequired: true, legalRequired: false, notice: "withheld" }), "申請 → 上長 → OSPO → 完了");
});

test("リポジトリの書き方が違っても、同じプロジェクトとして扱う", async () => {
  for (const url of ["https://github.com/Example/Queue-JS.git", "http://www.github.com/example/queue-js/pull/12", "git@github.com:example/queue-js.git", "ssh://git@github.com/example/queue-js", "https://github.com/example/queue-js?tab=readme#top"]) {
    assert.equal(repositoryKey(url), "github.com/example/queue-js", url);
  }
  assert.equal(repositoryKey("https://gitlab.com/group/sub/app/-/merge_requests/3"), "gitlab.com/group/sub/app");
  assert.equal(coversUrl("https://github.com/example/queue", "https://github.com/example/queue-js"), false);
  assert.equal((await submit(ready({ repositoryUrl: `${REPO}.git`, pullRequestUrl: `${REPO}/pull/3` }))).status, "completed");
});

test("禁止したプロジェクトは、入力中に理由を示し、書き方を変えても提出できない", async () => {
  await project("https://example.com/closed", "prohibited");
  for (const data of [ready({ repositoryUrl: "https://example.com/closed?x=1" }), ready({ repositoryUrl: "https://example.com/closed.git" }), ready({ pullRequestUrl: "https://example.com/closed/pull/1" })]) {
    assert.equal((await previewRoute({ actor: tanaka(), type: "contribution", data })).blocked?.message, "提出は禁止です。");
    await assert.rejects(submit(data), refuses("contribution_prohibited"));
  }
  await sql("insert into projects (id, name, repo_url, tier, status, requested_by) select 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name, repo_url || '.git', 'individual', 'approved', requested_by from projects where id = $1", [projectId]);
  assert.deepEqual(await lacking(ready()), ["project"]);
});

test("必須研修で止める設定なら、入力中に理由と研修へのリンクを示す", async () => {
  const settings = await getSettings();
  await updateSettings({ ...settings, education: { ...settings.education, requiredPublication: true } });
  await sql("delete from training_records");
  await sql("delete from qualifications");
  const { blocked } = await previewRoute({ actor: tanaka(), type: "publication", data: {} });
  assert.match(blocked!.message, /研修/);
  assert.match(blocked!.href, /^\/training/);
});

test("他人の下書きは判定できず、届け出の担当者は成立した届け出だけを見られる", async () => {
  const { id } = await createApplication({ actor: tanaka(), type: "contribution", fiscalYear: await fiscalYearNow(), submit: false, data: ready() });
  await assert.rejects(previewRoute({ actor: actorOf("sato"), applicationId: id, data: {} }), refuses("not_found", 404));
  const done = await submit();
  const clerk = { ...actorOf("takahashi"), capabilities: new Set(["note.manage"]) } as unknown as Actor;
  assert.deepEqual((await listApplications(clerk)).map((item) => item.id), [done.id]);
  assert.equal((await getApplication(clerk, done.id)).id, done.id);
  await assert.rejects(getApplication(clerk, id), refuses("forbidden", 403));
  assert.deepEqual((await listApplications(actorOf("sato"), { status: "notice" })).map((item) => item.id), [done.id]);
  assert.equal((await listInbox(actorOf("sato"))).some((item) => item.id === done.id), false);
});

test("抜き取り確認の割合が1なら、一覧と通知に印が付く", async () => {
  const settings = await getSettings();
  await updateSettings({ ...settings, prereview: { ...settings.prereview, spotCheckRate: 1 } });
  const done = await submit();
  assert.equal(done.notice?.spotCheck, true);
  assert.equal((await sql("select 1 from notifications where title = '届け出が成立しました（抜き取り確認の対象）' and capability = 'note.manage'")).length, 1);
});

const OTHERS = [
  "https://github.com/acme/lib/../../evil/repo",
  "https://github.com/acme/lib/%2e%2e/%2e%2e/evil/repo",
  "https://github.com/acme%2flib",
  "https://evil.example#@github.com/acme/lib",
  "https://evil.example?@github.com/acme/lib",
  "https://evil.example\\@github.com/acme/lib",
  "javascript://github.com/acme/lib",
  "https://github.com:8443/acme/lib",
  "https://github.com.evil.example/acme/lib",
  "https://github.com/acme/%zz",
  "https://github.com/acme/lib/%2e%2e%00/evil",
  "https://github.com/acme/lib/..%5c%2e",
  "git@github.com:2600/acme/lib",
  "ssh://git@github.com:2222/acme/lib",
  "https://github.com/acme/-/lib",
];

test("別のリポジトリを開くURLは、承認済みのリポジトリとして扱わない", async () => {
  const approved = "https://github.com/acme/lib";
  await project(approved, "preapproved");
  await grantBlanket(tanaka(), approved);
  assert.deepEqual(await lacking(ready({ repositoryUrl: approved })), []);
  for (const url of OTHERS) {
    assert.deepEqual(await lacking(ready({ repositoryUrl: url })), ["project"], url);
    assert.deepEqual(await lacking(ready({ repositoryUrl: approved, pullRequestUrl: url })), ["project"], url);
    assert.notEqual((await submit(ready({ repositoryUrl: url }))).status, "completed", url);
  }
  await project("https://git.example.org/?p=public.git", "preapproved");
  await grantBlanket(tanaka(), "https://git.example.org/?p=public.git");
  assert.deepEqual(await lacking(ready({ repositoryUrl: "https://git.example.org/?p=public.git" })), []);
  assert.deepEqual(await lacking(ready({ repositoryUrl: "https://git.example.org/?p=secret.git" })), ["project"]);
});

test("禁止したリポジトリは、どの書き方でも見つける", () => {
  for (const url of ["https://github.com:443/bad/repo", "http://github.com:443/bad/repo", "https://github.com./bad/repo", "github.com/bad/%72epo", "https://github.com/x/../bad/repo", "https://user@github.com/bad/repo", "git://github.com/bad/repo.git", "ssh://git@github.com:22/bad/repo", "ssh://github.com/bad/repo", "https://github.com/bad/repo/blob/main/my%20file.md", "https://github.com/bad/repo/tree/feat%2Fx"]) {
    assert.equal(reachesUrl("https://github.com/bad/repo", url), true, url);
  }
  assert.equal(coversUrl("https://gitlab.com/grp/app", "https://gitlab.com/grp/app.git/tree"), true);
  assert.equal(reachesUrl("https://gitlab.com/grp/app", "https://gitlab.com/grp/app?x=1"), true);
  assert.equal(reachesUrl("https://gitlab.com/grp/app", "https://gitlab.com/grp/app/tree/feat%2Fx"), true);
  assert.equal(coversUrl("https://gitlab.com/grp/app", "https://gitlab.com/grp/app/-/merge_requests/3?tab=diffs"), true);
  assert.equal(coversUrl("https://gitlab.com/grp/app", "https://gitlab.com/grp/app/..%2f..%2fevil/x"), false);
  assert.equal(repositoryKey("https://git.example.org/?p=Public.git"), repositoryKey("https://git.example.org/?p=public.git"));
  assert.equal(coversUrl("not a url", "not a url"), false);
});

test("条件付き承認のプロジェクトも成立する", async () => {
  await project("https://example.com/conditional", "conditional");
  await grantBlanket(tanaka(), "https://example.com/conditional");
  assert.equal((await submit(ready({ repositoryUrl: "https://example.com/conditional" }))).status, "completed");
});

test("差し戻された届け出を更新しても、すぐには成立しない", async () => {
  const done = await submit();
  const copy = await renewApplication({ actor: tanaka(), applicationId: done.id });
  assert.equal((await previewRoute({ actor: tanaka(), applicationId: copy.id, data: ready() })).judgment.allowed, true);
  await transitionApplication({ actor: actorOf("sato"), applicationId: done.id, action: "send_back", comment: "範囲外", lockVersion: done.lockVersion });
  assert.equal((await previewRoute({ actor: tanaka(), applicationId: copy.id, data: ready() })).judgment.sentBack, true);
  await sql("update applications set status = 'completed' where id = $1", [copy.id]);
  const second = await renewApplication({ actor: tanaka(), applicationId: copy.id });
  await sql("update applications set status = 'draft' where id = $1", [copy.id]);
  assert.equal((await previewRoute({ actor: tanaka(), applicationId: second.id, data: ready() })).judgment.sentBack, true);
  const draft = await getApplication(tanaka(), copy.id);
  await transitionApplication({ actor: tanaka(), applicationId: copy.id, action: "submit", lockVersion: draft.lockVersion });
  assert.equal((await getApplication(tanaka(), copy.id)).status, "manager_review");
});

const filed = async (id: string) => (await getApplication(actorOf("yamada"), id)).status;
const act = async (user: Parameters<typeof actorOf>[0], id: string, action: "send_back" | "submit" | "approve" | "reject") =>
  transitionApplication({ actor: actorOf(user), applicationId: id, action, comment: "理由", lockVersion: (await getApplication(actorOf("yamada"), id)).lockVersion });

test("差し戻しの審査が終わるまで、同じ人の同じリポジトリの新しい申請は承認へ進み、入力中に理由を示す", async () => {
  const back = await submit();
  await act("sato", back.id, "send_back");
  const held = async () => (await previewRoute({ actor: tanaka(), type: "contribution", data: ready() })).judgment.conditions.filter((item) => !item.ok);
  assert.deepEqual(await held(), [{ key: "returned", ok: false, href: `/applications/${back.id}` }]);
  assert.equal((await submit()).status, "manager_review");
  assert.equal((await submit(ready({ repositoryUrl: `${REPO}.git`, pullRequestUrl: `${REPO}/pull/9` }))).status, "manager_review");
  await act("tanaka", back.id, "submit");
  assert.equal((await held()).length, 1);
  await act("suzuki", back.id, "approve");
  assert.equal((await held()).length, 1);
  await act("sato", back.id, "approve");
  assert.deepEqual([await filed(back.id), await held()], ["completed", []]);
  assert.equal((await submit()).status, "completed");
});

test("却下で審査が終わったときも、差し戻しは残らない", async () => {
  const back = await submit();
  await act("sato", back.id, "send_back");
  await act("tanaka", back.id, "submit");
  await act("suzuki", back.id, "reject");
  assert.equal((await submit()).status, "completed");
});

test("別のリポジトリと別の申請者は止めない", async () => {
  await project("https://example.com/other", "preapproved");
  await grantBlanket(tanaka(), "https://example.com/other");
  const back = await submit();
  await act("sato", back.id, "send_back");
  assert.equal((await submit(ready({ repositoryUrl: "https://example.com/other" }))).status, "completed");
  await sql("insert into qualifications (id, developer_id, status, manager_id, expires_at) values ('q-yamada', $1, 'qualified', $2, '2099-01-01')", [DEMO_USERS.yamada.id, DEMO_USERS.suzuki.id]);
  await sql("insert into training_records (id, user_id, course_id, completed_on, expires_on, recorded_by, note) select 't-yamada', $1, code, '2026-04-01', '2099-01-01', $1, '' from training_courses where required = 1", [DEMO_USERS.yamada.id]);
  await grantBlanket(actorOf("yamada"), REPO);
  assert.equal((await submit(ready(), actorOf("yamada"))).status, "completed");
});

test("通常の申請の差し戻しと、後から直したURLと、PRだけのURLも見つける", async () => {
  for (const [first, corrected] of [
    [ready({ withinScope: false }), ready({ repositoryUrl: "https://example.com/moved" })],
    [ready({ repositoryUrl: "" }), ready()],
    [ready({ repositoryUrl: "", pullRequestUrl: `${REPO}/pull/5` }), null],
    [ready({ repositoryUrl: `${REPO}/tree/main` }), null],
    [ready({ repositoryUrl: `${REPO} (main)` }), null],
    [ready({ repositoryUrl: `リポジトリ ${REPO}（main）` }), null],
  ] as const) {
    const back = await submit(first);
    await act("suzuki", back.id, "send_back");
    if (corrected) await saveApplication({ actor: tanaka(), applicationId: back.id, fiscalYear: await fiscalYearNow(), data: corrected, lockVersion: back.lockVersion + 1 });
    assert.deepEqual(await lacking(ready()), ["returned"], JSON.stringify(first));
    await sql("update applications set status = 'legal_review' where id = $1", [back.id]);
    assert.deepEqual(await lacking(ready()), ["returned"]);
    await sql("update applications set type = 'publication' where id = $1", [back.id]);
    assert.deepEqual(await lacking(ready()), []);
    await sql("update applications set status = 'rejected', type = 'contribution' where id = $1", [back.id]);
    assert.deepEqual(await lacking(ready()), []);
  }
});

test("括弧を含む別のリポジトリは、禁止にも保留にも巻き込まず、長い入力でも止まらない", async () => {
  await project("https://example.com/banned", "prohibited");
  const blocked = async (repositoryUrl: string) => (await previewRoute({ actor: tanaka(), type: "contribution", data: ready({ repositoryUrl }) })).blocked;
  assert.ok(await blocked("https://example.com/banned"));
  assert.equal(await blocked("https://example.com/banned(old)"), null);
  assert.equal(await blocked("https://example.com/other (fork of https://example.com/banned )"), null);
  const back = await submit(ready({ repositoryUrl: `${REPO}(old)` }));
  await act("suzuki", back.id, "send_back");
  assert.deepEqual(await lacking(ready()), []);
  await sql("update application_versions set data = json_set(data, '$.repositoryUrl', $2) where application_id = $1", [back.id, "a ".repeat(500_000)]);
  const start = performance.now();
  await lacking(ready());
  assert.ok(performance.now() - start < 2000);
});

test("長すぎるURLと入れ子の値は、確かめる前に断り、上限を少し超えた下書きは残す", async () => {
  const long = `https://example.com/${".".repeat(100_000)}x`;
  await assert.rejects(previewRoute({ actor: tanaka(), type: "contribution", data: { repositoryUrl: long } }), /長すぎます/);
  await assert.rejects(previewRoute({ actor: tanaka(), type: "contribution", data: { title: [["x"]] } }), /入力内容が不正です/);
  await assert.rejects(registerProject({ actor: tanaka(), name: "long", repoUrl: `https://example.com/${"/".repeat(200_000)}x` }), /長すぎます/);
  const stored = await createApplication({ actor: tanaka(), type: "contribution", fiscalYear: await fiscalYearNow(), data: ready({ repositoryUrl: long }), submit: false });
  await assert.rejects(act("tanaka", stored.id, "submit"), (error: unknown) => error instanceof AppError && "repositoryUrl" in ((error.details as { fields?: object })?.fields ?? {}));
  await assert.rejects(act("suzuki", stored.id, "submit"), (error: unknown) => error instanceof AppError && error.status === 403);
  const start = performance.now();
  repositoryKey(long);
  assert.ok(performance.now() - start < 1000);
  const draft = ready({ repositoryUrl: `https://example.com/${"a".repeat(300)}` });
  const { id } = await createApplication({ actor: tanaka(), type: "contribution", fiscalYear: await fiscalYearNow(), data: draft, submit: false });
  assert.deepEqual((await getApplication(tanaka(), id)).data.repositoryUrl, [draft.repositoryUrl]);
  await previewRoute({ actor: tanaka(), type: "contribution", data: draft });
});

test("版を増やさないワークフローでも見つけ、締まった年度の差し戻しは数えない", async () => {
  const back = await submit();
  await sql("update applications set workflow_snapshot = replace(workflow_snapshot, '\"newVersion\":true', '\"newVersion\":false') where id = $1", [back.id]);
  await act("sato", back.id, "send_back");
  const returned = await getApplication(actorOf("yamada"), back.id);
  assert.equal(returned.currentVersion, 1);
  await saveApplication({ actor: tanaka(), applicationId: back.id, fiscalYear: await fiscalYearNow(), data: ready({ repositoryUrl: "https://example.com/moved" }), lockVersion: returned.lockVersion });
  assert.deepEqual(await lacking(ready()), ["returned"]);
  await sql("update applications set fiscal_year = 2000 where id = $1", [back.id]);
  assert.deepEqual(await lacking(ready()), []);
});

test("受講記録の取り消しで資格が止まると、資格と研修の両方が足りず、すぐには成立しない", async () => {
  const [record] = await sql<{ id: string }>("select id from training_records where user_id = $1 and revoked_at is null", [DEMO_USERS.tanaka.id]);
  assert.deepEqual(await revokeRecord(actorOf("sato"), record.id, "誤り"), { suspended: 1 });
  assert.deepEqual(await lacking(ready()), ["qualification", "training"]);
});

test("デモでも、差し戻しが残る間は承認へ進む", () => {
  const state = createInitialDemoState();
  state.settings.fastRouteEnabled = true;
  const repositoryUrl = state.projects.find((item) => item.effectiveStatus === "approved" && item.tier === "preapproved")!.repoUrl;
  const owner = state.qualifications.find((item) => item.effectiveStatus === "qualified")!.userId;
  const applicant = { id: owner, capabilities: new Set(["note.create"]) };
  const data = ready({ repositoryUrl });
  const preview = () => demoPreview(state, applicant, "contribution", data).judgment;
  assert.equal(demoPreview(state, applicant, "contribution", { ...data, repositoryUrl: `https://github.com/acme/${"a".repeat(2000)}` }).blocked?.message, "URLが長すぎます");
  const grant = { projectId: state.projects.find((item) => item.repoUrl === repositoryUrl)!.id, expiresOn: "2099-01-01" };
  const blanket = { ...state.applications.find((item) => item.id === "app-blanket")!, applicantId: owner, data: { repositoryUrl }, policy: { managerRequired: false, legalRequired: false, grant } };
  state.applications = [blanket];
  assert.equal(preview().allowed, true);
  const sent = { ...createInitialDemoState().applications.find((item) => item.type === "contribution")!, id: "back", applicantId: owner, status: "ospo_review" as const, data: { repositoryUrl } };
  const back = { ...transitioned(state, { ...state.users[0], capabilities: new Set() }, sent, "send_back", "理由", ""), data: { repositoryUrl: "https://example.com/moved" } };
  state.applications.push(back);
  assert.deepEqual([preview().allowed, preview().conditions.find((item) => !item.ok)?.key], [false, "returned"]);
  state.applications = [blanket, { ...back, applicantId: "someone" }];
  assert.equal(preview().allowed, true);
  state.applications = [blanket, { ...back, status: "completed" }];
  assert.equal(preview().allowed, true);
});

test("見られないプロジェクトの状態と条件は、判定結果に出さない", async () => {
  const { id } = await registerProject({ actor: actorOf("sato"), name: "hidden", repoUrl: "https://example.com/hidden" });
  await sql("update projects set conditions = '非公開の条件' where id = $1", [id]);
  const shown = async (actor: Actor) => (await previewRoute({ actor, type: "contribution", data: ready({ repositoryUrl: "https://example.com/hidden" }) })).judgment.conditions;
  const mine = await shown(tanaka());
  assert.equal(mine.find((item) => item.key === "project")?.match, "not_listed");
  assert.equal(JSON.stringify(mine).includes("非公開の条件"), false);
  assert.equal((await shown(actorOf("sato"))).find((item) => item.key === "project")?.match, "not_reviewed");
});

test("届け出の絞り込みは、書き出しにも効く", async () => {
  const done = await submit();
  await createApplication({ actor: tanaka(), type: "contribution", fiscalYear: await fiscalYearNow(), submit: false, data: ready() });
  assert.deepEqual((await loadExportRecords(null, { status: "notice" })).map((item) => item.id), [done.id]);
});

test("組織のワークフローに届け出の遷移が足りないと、判定せずに警告する", (t) => {
  const workflow = loadWorkflow("contribution");
  const without = { ...workflow, transitions: workflow.transitions.filter((item) => item.guard !== "noticeFiled") };
  assert.deepEqual(noticeGaps(without, loadForm(workflow.form)), ["a transition with guard: noticeFiled"]);
  const org = mkdtempSync(path.join(tmpdir(), "ospo-org-"));
  mkdirSync(path.join(org, "config/workflows"), { recursive: true });
  writeFileSync(path.join(org, "config/workflows/contribution.yaml"), JSON.stringify(without));
  process.env.OSPO_ORG_DIR = org;
  t.after(() => delete process.env.OSPO_ORG_DIR);
  assert.match(readAllConfig().join("\n"), /guard: noticeFiled/);
});

test("判断前の候補を同じリポジトリで登録しても、承認済みのプロジェクトは止まらない。区分のないものは成立しない", async () => {
  const add = (id: string, url: string, status: string, tier: string) =>
    sql("insert into projects (id, name, repo_url, tier, status, requested_by) values ($1, 'x', $2, $3, $4, $5)", [id, url, tier, status, DEMO_USERS.suzuki.id]);
  await add("cccccccc-cccc-4ccc-8ccc-cccccccccccd", `${REPO}.git`, "candidate", "unset");
  assert.deepEqual(await lacking(ready()), []);
  await add("cccccccc-cccc-4ccc-8ccc-ccccccccccce", "https://example.com/unset", "approved", "unset");
  assert.deepEqual(await lacking(ready({ repositoryUrl: "https://example.com/unset" })), ["project"]);
});

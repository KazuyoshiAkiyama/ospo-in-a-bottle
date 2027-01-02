// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { demoPreview, withPermit } from "../src/demo/notice";
import { createInitialDemoState } from "../src/demo/seed";
import { createManualAmount, listAmounts } from "../src/server/amounts";
import { createApplication, getApplication, listApplications, previewRoute, renewApplication, transitionApplication } from "../src/server/applications";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { loadExportRecords } from "../src/server/export";
import { applyQualification, decideProjectTier, listProjects, registerProject, transitionQualification } from "../src/server/prereview";
import { addMonths, tokyoToday } from "../src/server/training";
import type { AppType } from "../src/shared/app-types";
import { TYPE_LABEL } from "../src/shared/labels";
import { actorOf, approveAll, contribution, fiscalYearNow, grantBlanket, publication, resetDb } from "./helpers";

const REPO = "https://github.com/example/queue-js";
const tanaka = () => actorOf("tanaka");
const registration = (overrides = {}) => ({ title: "queue-js の登録", projectName: "queue-js", repositoryUrl: REPO, license: "MIT", purpose: "業務で使う", scope: "不具合の修正だけ", ...overrides });
const blanket = (repositoryUrl = REPO) => ({ title: "包括申請", projectName: "queue-js", projectRole: "contributor", repositoryUrl, scope: "不具合の修正", purpose: "業務で使う" });
const membership = (overrides = {}) => ({ title: "財団に入る", communityName: "Example Foundation", communityUrl: "https://example.org/join", purpose: "議決に加わる", fee: 80000, feeCurrency: "JPY", startsOn: "2027-01-01", endsOn: "2027-12-31", companyAgreement: "no", takesOffice: false, sharesConfidential: false, ...overrides });
const submit = async (type: AppType, data: unknown, actor = tanaka()) => (await createApplication({ actor, type, fiscalYear: await fiscalYearNow(), submit: true, data })).id;
const open = (id: string) => getApplication(actorOf("yamada"), id);
const contribute = async (repositoryUrl = REPO) => open(await submit("contribution", contribution({ repositoryUrl, withinScope: true })));
const lacking = async (repositoryUrl = REPO) =>
  (await previewRoute({ actor: tanaka(), type: "contribution", data: contribution({ repositoryUrl, withinScope: true }) })).judgment.conditions.filter((item) => !item.ok).map((item) => item.key);
const refuses = (pattern: RegExp) => (error: unknown) => error instanceof AppError && pattern.test(error.message);

async function qualify() {
  const applied = await applyQualification({ actor: tanaka() });
  const consented = await transitionQualification({ actor: actorOf("suzuki"), qualificationId: applied.id, action: "approve", lockVersion: applied.lockVersion });
  await transitionQualification({ actor: actorOf("sato"), qualificationId: applied.id, action: "approve", lockVersion: consented.lockVersion });
}

beforeEach(resetDb);

test("登録、包括申請、貢献の順に進むと、貢献だけが承認なしの届け出で成立する", async () => {
  await qualify();
  const project = await submit("project_registration", registration());
  assert.equal((await open(project)).status, "manager_review");
  assert.equal((await listProjects(tanaka())).length, 0);
  await approveAll(project);
  const [row] = await listProjects(tanaka());
  assert.deepEqual([row.name, row.tier, row.effectiveStatus, row.conditions], ["queue-js", "conditional", "approved", "不具合の修正だけ"]);
  assert.deepEqual(await lacking(), ["blanket"]);
  assert.equal((await contribute()).status, "manager_review");

  const request = await submit("blanket_contribution", blanket());
  assert.equal((await open(request)).status, "manager_review");
  assert.deepEqual(await lacking(), ["blanket"]);
  await approveAll(request);
  assert.deepEqual((await open(request)).policy.grant, { projectId: row.id, expiresOn: new Date(Date.parse(addMonths(tokyoToday(), 12)) - 86_400_000).toISOString().slice(0, 10) });
  for (let i = 0; i < 2; i += 1) {
    const done = await contribute();
    assert.deepEqual([done.status, done.policy.notice], ["completed", "filed"]);
  }
});

test("3つの種類は、入力の途中でも提出の後でも必ず承認が要り、理由を示せる", async () => {
  await qualify();
  await approveAll(await submit("project_registration", registration()));
  for (const [type, data] of [["project_registration", registration()], ["blanket_contribution", blanket()], ["community_membership", membership({ fee: 0 })]] as const) {
    const shown = await previewRoute({ actor: tanaka(), type, data });
    assert.deepEqual([shown.type, shown.judgment.allowed, shown.blocked], [type, false, null]);
    assert.equal((await open(await submit(type, data))).status, "manager_review");
  }
});

test("包括承認は本人とプロジェクトの組だけに効き、ほかの人とほかのプロジェクトは都度承認になる", async () => {
  await qualify();
  for (const url of [REPO, "https://github.com/example/other"]) await approveAll(await submit("project_registration", registration({ repositoryUrl: url })));
  await grantBlanket(tanaka(), REPO);
  assert.deepEqual(await lacking(), []);
  assert.deepEqual(await lacking("https://github.com/example/other"), ["blanket"]);
  const shown = await previewRoute({ actor: actorOf("suzuki"), type: "contribution", data: contribution({ repositoryUrl: REPO, withinScope: true }) });
  assert.ok(shown.judgment.conditions.some((item) => item.key === "blanket" && !item.ok));
});

test("1年の期限が切れると都度承認に戻り、更新も承認を通した後にだけ効く", async () => {
  await qualify();
  await approveAll(await submit("project_registration", registration()));
  const first = await grantBlanket(tanaka(), REPO);
  const expire = (day: string) => sql("update applications set policy = json_set(policy, '$.grant.expiresOn', $2) where id = $1", [first, day]);
  await expire(tokyoToday());
  assert.deepEqual(await lacking(), []);
  await expire("2026-12-31");
  assert.deepEqual(await lacking(), ["blanket"]);
  assert.equal((await contribute()).status, "manager_review");
  const { id } = await renewApplication({ actor: tanaka(), applicationId: first });
  await transitionApplication({ actor: tanaka(), applicationId: id, action: "submit", lockVersion: 1 });
  assert.equal((await open(id)).status, "manager_review");
  assert.deepEqual(await lacking(), ["blanket"]);
  await approveAll(id);
  assert.deepEqual(await lacking(), []);
});

test("プロジェクトの期限切れと禁止、資格の停止、包括承認の差し戻しで、すぐに効かなくなる", async () => {
  await qualify();
  await approveAll(await submit("project_registration", registration()));
  const id = await grantBlanket(tanaka(), REPO);
  await sql("update projects set expires_at = '2020-01-01T03:00:00.000Z'");
  assert.deepEqual(await lacking(), ["project"]);
  await approveAll(await submit("project_registration", registration({ repositoryUrl: `${REPO}.git` })));
  assert.equal((await listProjects(tanaka())).length, 1);
  assert.deepEqual(await lacking(), []);
  await sql("update qualifications set expires_at = '2020-01-01T03:00:00.000Z'");
  assert.deepEqual(await lacking(), ["qualification"]);
  await sql("update qualifications set expires_at = '2099-01-01T03:00:00.000Z'");
  const send = (who: Parameters<typeof actorOf>[0], lockVersion: number) => transitionApplication({ actor: actorOf(who), applicationId: id, action: "send_back", comment: "異動のため", lockVersion });
  const { lockVersion } = await open(id);
  await assert.rejects(send("suzuki", lockVersion), (error: unknown) => error instanceof AppError && error.status === 403);
  await send("sato", lockVersion);
  assert.deepEqual(await lacking(), ["blanket"]);
});

test("登録前、資格なし、禁止のプロジェクトでは包括申請を出せず、審査中に条件を失えば承認しても成立しない", async () => {
  await assert.rejects(submit("blanket_contribution", blanket()), refuses(/登録と承認が済んだ/));
  assert.equal((await previewRoute({ actor: tanaka(), type: "blanket_contribution", data: blanket() })).blocked?.href, "/applications/new?type=project_registration");
  await approveAll(await submit("project_registration", registration()));
  await assert.rejects(submit("blanket_contribution", blanket()), refuses(/資格が必要/));
  await qualify();
  const id = await submit("blanket_contribution", blanket());
  const [project] = await listProjects(actorOf("sato"));
  await decideProjectTier({ actor: actorOf("sato"), projectId: project.id, tier: "prohibited", prohibitionReason: "提出は禁止です。" });
  await assert.rejects(approveAll(id), refuses(/提出は禁止です/));
  assert.equal((await open(id)).status, "ospo_review");
  await assert.rejects(submit("project_registration", registration()), refuses(/提出は禁止です/));
});

test("組織のURLの登録は配下のリポジトリに効き、個別に審査したリポジトリはその結果を優先する", async () => {
  await qualify();
  await approveAll(await submit("project_registration", registration({ repositoryUrl: "https://github.com/example", scope: "" })));
  await grantBlanket(tanaka(), "https://github.com/example");
  assert.deepEqual(await lacking(), []);
  assert.deepEqual(await lacking("https://github.com/example-other/queue-js"), ["project", "blanket"]);
  const { id } = await registerProject({ actor: actorOf("sato"), name: "queue-js", repoUrl: REPO });
  assert.deepEqual(await lacking(), []);
  await decideProjectTier({ actor: actorOf("sato"), projectId: id, tier: "individual" });
  assert.deepEqual(await lacking(), ["project"]);
  for (const url of ["https://github.com", "example", ""]) await assert.rejects(submit("project_registration", registration({ repositoryUrl: url })), AppError);
});

test("登録の権限がない人は、参加プロジェクトの登録を申請できない", async () => {
  const without = { ...tanaka(), capabilities: new Set([...tanaka().capabilities].filter((item) => item !== "project.create")) };
  await assert.rejects(submit("project_registration", registration(), without), (error: unknown) => error instanceof AppError && error.status === 403);
});

test("入会は、契約がないと答えたときだけ法務を省き、どれも承認で完了する", async () => {
  for (const [companyAgreement, legal] of [["no", false], ["yes", true], ["unsure", true]] as const) {
    const id = await submit("community_membership", membership({ companyAgreement }));
    const waiting = await open(id);
    assert.deepEqual([waiting.status, waiting.policy.legalRequired], ["manager_review", legal]);
    await approveAll(id);
    assert.equal((await open(id)).status, "completed");
  }
  await assert.rejects(submit("community_membership", membership({ communityUrl: "javascript:alert(1)" })), refuses(/URL/));
  await assert.rejects(submit("community_membership", membership({ endsOn: "2026-12-31" })), refuses(/終了日/));
});

test("支払いは完了した入会だけに、会計システムの番号を付けて記録する", async () => {
  const id = await submit("community_membership", membership());
  const pay = async (overrides = {}, who: Parameters<typeof actorOf>[0] = "sato") =>
    createManualAmount(actorOf(who), { fiscalYear: await fiscalYearNow(), category: "membership", title: "年会費", amount: 80000, occurredOn: "2027-01-05", referenceNo: "ACC-1", applicationId: id, ...overrides });
  await assert.rejects(pay(), refuses(/完了した入会/));
  await approveAll(id);
  await assert.rejects(pay({ referenceNo: "" }), refuses(/会計システムの番号/));
  await assert.rejects(pay({ applicationId: null }), refuses(/完了した入会/));
  await assert.rejects(pay({ category: "sponsor" }), refuses(/完了した入会/));
  await assert.rejects(pay({}, "tanaka"), (error: unknown) => error instanceof AppError && error.status === 403);
  await pay();
  const { items } = await listAmounts(actorOf("sato"), { applicationId: id });
  await assert.rejects(pay(), refuses(/記録済み/));
  await pay({ referenceNo: "ACC-2" });
  const other = await submit("publication", publication());
  await approveAll(other);
  await assert.rejects(pay({ applicationId: other }), refuses(/完了した入会/));
  assert.equal((await listAmounts(actorOf("sato"), { category: "membership" })).items.length, 2);
  assert.equal((await listAmounts(actorOf("sato"), { category: "sponsor" })).items.length, 0);
  assert.deepEqual(items.map((item) => [item.category, item.referenceNo, item.amount, item.applicationId]), [["membership", "ACC-1", 80000, id]]);
});

test("デモでも、登録と包括申請の承認の後にだけ届け出で成立し、期限が切れると都度承認に戻る", () => {
  let state = createInitialDemoState();
  const actor = { ...state.users[0], capabilities: new Set(["note.create"]) };
  const url = "https://github.com/example-labs/tool";
  const unmet = (repositoryUrl: string) => demoPreview(state, actor, "contribution", contribution({ repositoryUrl, withinScope: true })).judgment.conditions.filter((item) => !item.ok).map((item) => item.key);
  state.settings.fastRouteEnabled = true;
  assert.deepEqual(unmet("https://github.com/example/queue-js"), []);
  assert.deepEqual(unmet("https://github.com/example/example-cli"), ["blanket"]);
  assert.deepEqual(unmet(url), ["project", "blanket"]);
  const registrationDone = { ...state.applications.find((item) => item.id === "app-project")!, status: "completed" as const };
  state = withPermit(state, registrationDone);
  assert.deepEqual(unmet(url), ["blanket"]);
  const granted = { ...state.applications.find((item) => item.id === "app-blanket")!, id: "new", data: { repositoryUrl: "https://github.com/example-labs", scope: "文書" } };
  state = withPermit({ ...state, applications: [granted, ...state.applications] }, granted);
  assert.deepEqual(unmet(url), []);
});

test("組織の登録の下で1つのリポジトリに受けた包括承認は、組織のほかのリポジトリに効かない", async () => {
  await qualify();
  await approveAll(await submit("project_registration", registration({ repositoryUrl: "https://github.com/example" })));
  const id = await grantBlanket(tanaka(), REPO);
  assert.equal((await open(id)).project?.repoUrl, "https://github.com/example");
  assert.deepEqual(await lacking(), []);
  assert.deepEqual(await lacking("https://github.com/example/other"), ["blanket"]);
});

test("登録の申請は、OSPOの厳しい判断を置き換えず、審査中の判断にも負ける", async () => {
  const decide = (projectId: string, tier: "individual" | "conditional") => decideProjectTier({ actor: actorOf("sato"), projectId, tier, conditions: "文書だけ" });
  const waiting = await submit("project_registration", registration({ scope: "" }));
  const { id } = await registerProject({ actor: actorOf("sato"), name: "queue-js", repoUrl: REPO });
  await decide(id, "individual");
  await assert.rejects(approveAll(waiting), refuses(/すでに判断/));
  await assert.rejects(submit("project_registration", registration()), refuses(/すでに判断/));
  await decide(id, "conditional");
  await approveAll(waiting);
  const [row] = await listProjects(actorOf("sato"));
  assert.deepEqual([row.tier, row.conditions], ["conditional", "文書だけ"]);
  await sql("update projects set status = 'excluded'");
  await assert.rejects(submit("project_registration", registration()), refuses(/すでに判断/));
});

test("年度が参照のみになっても包括承認を差し戻せ、更新は今の年度で作る", async () => {
  await qualify();
  await approveAll(await submit("project_registration", registration()));
  const id = await grantBlanket(tanaka(), REPO);
  const year = await fiscalYearNow();
  await sql("update applications set fiscal_year = 2000 where id = $1", [id]);
  const renewed = await renewApplication({ actor: tanaka(), applicationId: id });
  assert.equal((await open(renewed.id)).fiscalYear, year);
  const seen = await getApplication(actorOf("sato"), id);
  assert.deepEqual(seen.actions.map((item) => item.action), ["send_back"]);
  await transitionApplication({ actor: actorOf("sato"), applicationId: id, action: "send_back", comment: "異動", lockVersion: seen.lockVersion });
  assert.deepEqual(await lacking(), ["blanket"]);
});

test("入力の途中でも、入会の誤りと登録の権限の不足を示す", async () => {
  const blocked = async (type: AppType, data: unknown, actor = tanaka()) => (await previewRoute({ actor, type, data })).blocked?.message ?? "";
  assert.match(await blocked("community_membership", membership({ communityUrl: "x" })), /URL/);
  const without = { ...tanaka(), capabilities: new Set([...tanaka().capabilities].filter((item) => item !== "project.create")) };
  assert.match(await blocked("project_registration", registration(), without), /権限/);
});

test("一覧と書き出しは、新しい種類で絞り込める", async () => {
  await submit("community_membership", membership());
  await submit("project_registration", registration());
  for (const type of ["community_membership", "project_registration"]) {
    assert.deepEqual((await listApplications(tanaka(), { type })).map((item) => item.type), [type]);
    assert.deepEqual((await loadExportRecords(null, { type })).map((item) => item.typeLabel), [TYPE_LABEL[type]]);
  }
});

test("組織への包括承認は、配下のリポジトリが個別に登録されても効き、組織の承認が切れると効かない", async () => {
  await qualify();
  await approveAll(await submit("project_registration", registration({ repositoryUrl: "https://github.com/example" })));
  await grantBlanket(tanaka(), "https://github.com/example");
  await approveAll(await submit("project_registration", registration()));
  assert.deepEqual(await lacking(), []);
  await sql("insert into projects (id, name, repo_url, tier, conditions, status) values ('dup', 'dup', 'https://www.github.com/example', 'individual', '', 'approved')");
  assert.deepEqual(await lacking(), ["blanket"]);
  await sql("delete from projects where id = 'dup'");
  assert.deepEqual(await lacking(), []);
  await sql("update projects set expires_at = '2020-01-01T00:00:00.000Z' where repo_url = 'https://github.com/example'");
  assert.deepEqual(await lacking(), ["blanket"]);
});

test("同じリポジトリは表記が違っても1つで、以前からの重複は再登録でそろって更新される", async () => {
  await approveAll(await submit("project_registration", registration()));
  await assert.rejects(registerProject({ actor: actorOf("sato"), name: "x", repoUrl: `${REPO}.git` }), refuses(/登録済み/));
  await sql("insert into projects (id, name, repo_url, tier, conditions, status) values ('dup', 'dup', $1, 'conditional', '', 'approved')", [`${REPO}.git`]);
  await sql("update projects set expires_at = '2020-01-01T00:00:00.000Z'");
  await approveAll(await submit("project_registration", registration({ projectName: "新しい名前" })));
  assert.deepEqual((await listProjects(actorOf("sato"))).map((row) => [row.name, row.effectiveStatus]), [["新しい名前", "approved"], ["新しい名前", "approved"]]);
  await qualify();
  await sql("update projects set expires_at = '2020-01-01T00:00:00.000Z' where id = 'dup'");
  await assert.rejects(grantBlanket(tanaka(), REPO), refuses(/登録と承認/));
  await assert.rejects(submit("project_registration", registration({ repositoryUrl: "https://github.com/orgs/example" })), refuses(/組織のURL/));
});

test("金額の登録の権限だけでも支払いを記録でき、同時に送っても同じ番号は1件だけ残る", async () => {
  const id = await submit("community_membership", membership());
  await approveAll(id);
  const sato = actorOf("sato");
  const writer = { ...sato, capabilities: new Set([...sato.capabilities].filter((item) => item !== "amounts.read")) };
  const pay = (referenceNo: string) => createManualAmount(writer, { fiscalYear: 2026, category: "membership", title: "会費", amount: 80000, occurredOn: "2026-12-20", referenceNo, applicationId: id });
  const results = await Promise.allSettled([pay("acc-1"), pay("ACC-1")]);
  assert.deepEqual(results.map((item) => item.status).sort(), ["fulfilled", "rejected"]);
});

test("申請の画面は、見る権限のないプロジェクトを出さない", async () => {
  const id = await submit("project_registration", registration());
  await registerProject({ actor: actorOf("sato"), name: "秘密の候補", repoUrl: REPO });
  assert.equal((await getApplication(tanaka(), id)).project, null);
  assert.equal((await open(id)).project?.name, "秘密の候補");
});

test("複数のURLの登録は、以前からの候補を含めてすべてのURLを承認済みにする", async () => {
  const other = "https://github.com/example/queue-tools";
  await registerProject({ actor: tanaka(), name: "queue-tools", repoUrl: other });
  await approveAll(await submit("project_registration", registration({ repositoryUrl: [REPO, other] })));
  for (const url of [REPO, other]) assert.equal((await lacking(url)).includes("project"), false, url);
  await approveAll(await submit("project_registration", registration({ repositoryUrl: [REPO, other] })));
  await assert.rejects(registerProject({ actor: tanaka(), name: "again", repoUrl: other }), refuses(/登録済み/));
});

test("別々のプロジェクトにまたがる包括申請は出せない", async () => {
  await qualify();
  const other = "https://github.com/example/other";
  await approveAll(await submit("project_registration", registration()));
  await approveAll(await submit("project_registration", registration({ repositoryUrl: other })));
  await assert.rejects(submit("blanket_contribution", { ...blanket(), repositoryUrl: [REPO, other] }), refuses(/プロジェクトごとに/));
});

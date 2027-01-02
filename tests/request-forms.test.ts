// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import ExcelJS from "exceljs";
import { createManualAmount, listAmounts } from "../src/server/amounts";
import { changeAddedFile, serveApplicationFile } from "../src/server/application-files";
import { copyApplication, createApplication, getApplication, previewRoute, saveApplication, transitionApplication } from "../src/server/applications";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { addMonths, tokyoToday } from "../src/server/training";
import { ecbQuote, fetchRate, tableQuote } from "../src/server/exchange";
import { loadExportRecords, renderExport } from "../src/server/export";
import { projectChoices } from "../src/server/permits";
import { serveFile } from "../src/server/training-files";
import { isLicenseExpression, joinLicense } from "../src/shared/license-expression";
import type { AppType } from "../src/server/types";
import { actorOf, approveAll, contribution, fiscalYearNow, resetDb, uploadPdf } from "./helpers";

beforeEach(resetDb);

type User = Parameters<typeof actorOf>[0];
const refuses = (code: string) => (error: unknown) => error instanceof AppError && error.code === code;

const upload = (user: User, name?: string) => uploadPdf(actorOf(user), name);

async function submit(type: AppType, data: Record<string, unknown>, user: User = "tanaka") {
  return (await createApplication({ actor: actorOf(user), type, fiscalYear: await fiscalYearNow(), data, submit: true, managerId: actorOf("suzuki").id })).id;
}

const talk = (patch: Record<string, unknown> = {}) => ({ title: "登壇", eventName: "OSS Day", startsOn: "2027-02-01", talkTitle: "計測", abstract: "概要", ...patch });
const project = (patch: Record<string, unknown> = {}) => ({ title: "登録", projectName: "twin", repositoryUrl: ["https://example.com/one", "https://example.com/two"], license: "MIT OR Apache-2.0", purpose: "業務で使うため", ...patch });

test("複数のURLは、1つでも承認されていなければ自動では成立しない", async () => {
  await approveAll(await submit("project_registration", project()));
  const match = async (urls: string[], pulls: string[] = []) =>
    (await previewRoute({ actor: actorOf("tanaka"), type: "contribution", data: contribution({ repositoryUrl: urls, pullRequestUrl: pulls }) })).judgment.conditions.find((item) => item.key === "project")?.match;
  assert.equal(await match(["https://example.com/one", "https://example.com/two"]), "ok");
  assert.equal(await match(["https://example.com/one", "https://example.com/three"]), "not_listed");
  assert.equal(await match(["https://example.com/one"], ["https://example.com/one/pull/1", "https://example.com/three/pull/1"]), "other_pull_request");
});

test("プロジェクトの選択肢には、承認済みと、自分が申請中の登録だけが仮として並ぶ", async () => {
  await approveAll(await submit("project_registration", project()));
  const waiting = await submit("project_registration", project({ projectName: "waiting", repositoryUrl: ["https://example.com/waiting"] }));
  const mine = await projectChoices(actorOf("tanaka"));
  assert.deepEqual(mine.find((item) => item.name === "twin")?.urls.sort(), ["https://example.com/one", "https://example.com/two"]);
  assert.equal(mine.find((item) => item.ref === `request:${waiting}`)?.status, "requested");
  assert.equal(mine.find((item) => item.name === "waiting")?.usable, false);
  assert.equal((await projectChoices(actorOf("suzuki"))).some((item) => item.name === "waiting"), false);
  const id = await submit("contribution", contribution({ projectName: "waiting", projectRef: `request:${waiting}`, repositoryUrl: ["https://example.com/waiting"] }));
  assert.equal((await getApplication(actorOf("tanaka"), id)).status, "manager_review");
});

test("ライセンスは一覧から式を組み立てられ、自由記述も通る", async () => {
  assert.equal(joinLicense("GPL-2.0-only", "WITH", "Classpath-exception-2.0"), "GPL-2.0-only WITH Classpath-exception-2.0");
  assert.equal(isLicenseExpression(joinLicense("MIT OR Apache-2.0", "AND", "BSD-3-Clause")), true);
  assert.equal(isLicenseExpression("独自ライセンス"), false);
  const id = await submit("project_registration", project({ license: "独自ライセンス（要確認）", remarks: "備考です" }));
  assert.equal((await getApplication(actorOf("tanaka"), id)).data.license, "独自ライセンス（要確認）");
});

test("登壇資料は承認時のものだけが必須で、後の資料は提出後に足せる", async () => {
  await assert.rejects(submit("event_talk", talk()), refuses("validation"));
  const draft = await upload("tanaka");
  const id = await submit("event_talk", talk({ materialsReview: [draft] }));
  const final = await upload("tanaka", "final.pdf");
  const change = (user: User, file: string, remove = false) => changeAddedFile({ actor: actorOf(user), applicationId: id, field: "materialsTalk", fileId: file, remove });
  const shown = async () => (await getApplication(actorOf("sato"), id)).addedFiles.flatMap((item) => item.files.map((file) => file.name));
  await change("tanaka", final.id);
  await change("tanaka", final.id);
  assert.deepEqual(await shown(), ["final.pdf"]);
  await change("tanaka", final.id, true);
  assert.deepEqual(await shown(), []);
  await assert.rejects(serveApplicationFile(actorOf("sato"), id, final.id, null), refuses("not_found"));
  await change("tanaka", final.id);
  assert.deepEqual(await shown(), ["final.pdf"]);
  await assert.rejects(change("sato", final.id, true), refuses("forbidden"));
});

test("申請の資料は、申請を読める人だけが開け、他人のファイルは付けられない", async () => {
  const mine = await upload("tanaka");
  const id = await submit("event_talk", talk({ materialsReview: [mine] }));
  assert.equal((await serveApplicationFile(actorOf("sato"), id, mine.id, null)).status, 200);
  await sql("insert into users (id, email, name, role, department) values ('66666666-6666-4666-8666-666666666666', 'x@example.com', 'X', 'developer', '')");
  const stranger = { ...actorOf("tanaka"), id: "66666666-6666-4666-8666-666666666666" };
  await assert.rejects(serveApplicationFile(stranger, id, mine.id, null), refuses("forbidden"));
  await assert.rejects(serveFile(stranger, mine.id, null), refuses("not_found"));
  await assert.rejects(createApplication({ actor: stranger, type: "event_talk", fiscalYear: await fiscalYearNow(), data: talk({ materialsReview: [mine] }), submit: false }), refuses("validation"));
});

test("申請の写しは新しい下書きになり、資料と確認は写らない", async () => {
  const id = await submit("contribution", contribution({ remarks: "前回と同じ" }));
  const copy = await copyApplication({ actor: actorOf("tanaka"), applicationId: id });
  const detail = await getApplication(actorOf("tanaka"), copy.id);
  assert.notEqual(copy.id, id);
  assert.equal(detail.status, "draft");
  assert.equal(detail.data.remarks, "前回と同じ");
  assert.equal(detail.data.claDcoConfirmed, false);
  const withFile = await submit("event_talk", talk({ materialsReview: [await upload("tanaka")] }));
  const second = await copyApplication({ actor: actorOf("tanaka"), applicationId: withFile });
  assert.equal((await getApplication(actorOf("tanaka"), second.id)).data.materialsReview, undefined);
});

test("書き出しのExcelは、申請の種類ごとのシートに項目を並べる", async () => {
  await submit("contribution", contribution({ remarks: "備考の中身", repositoryUrl: ["https://example.com/a", "https://example.com/b"] }));
  const { body } = await renderExport(await loadExportRecords(actorOf("tanaka"), {}), "xlsx");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(body as unknown as ArrayBuffer);
  const sheet = workbook.getWorksheet("貢献申請");
  assert.ok(sheet);
  const headers = (sheet.getRow(1).values as unknown[]).map(String);
  assert.equal(sheet.getRow(2).getCell(headers.indexOf("備考")).value, "備考の中身");
  assert.match(JSON.stringify(sheet.getRow(2).values), /example\.com\/a\\nhttps:\/\/example\.com\/b/);
});

test("為替レートの問い合わせは通貨と日付だけを送り、失敗や古いレートは使わない", async () => {
  const sent: string[] = [];
  const answer = (body: unknown, status = 200) => async (url: string, init: RequestInit) => {
    sent.push(`${url} ${JSON.stringify({ ...init, signal: undefined })}`);
    return new Response(JSON.stringify(body), { status });
  };
  const good = { date: "2026-12-30", base: "USD", quote: "JPY", rate: 156.5 };
  assert.deepEqual({ ...(await fetchRate("USD", "2027-01-01", answer(good))), fetchedAt: "" }, { rate: 156.5, date: "2026-12-30", source: "frankfurter", fetchedAt: "" });
  assert.match(sent[0], /^https:\/\/api\.frankfurter\.dev\/v2\/rate\/USD\/JPY\?date=2027-01-01 /);
  for (const bad of [answer([]), answer(good, 500), answer({ ...good, date: "2026-11-01" }), answer({ ...good, rate: 0 }), async () => { throw new Error("offline"); }]) {
    await assert.rejects(fetchRate("USD", "2027-01-01", bad), refuses("rate_unavailable"));
  }
  const asked = sent.length;
  await assert.rejects(fetchRate("USD", addMonths(tokyoToday(), 1), answer(good)), refuses("rate_unavailable"));
  assert.equal(sent.length, asked);
});

test("ECBと自社の表は、支払日以前の最新のレートを使う", () => {
  const xml = '<Cube><Cube time="2026-12-30"><Cube currency="USD" rate="1.25"/><Cube currency="JPY" rate="200"/></Cube><Cube time="2026-12-29"><Cube currency="USD" rate="1"/><Cube currency="JPY" rate="100"/></Cube></Cube>';
  assert.deepEqual(ecbQuote(xml, "USD", "JPY", "2027-01-01"), { date: "2026-12-30", rate: 160 });
  assert.deepEqual(ecbQuote(xml, "EUR", "JPY", "2026-12-29"), { date: "2026-12-29", rate: 100 });
  const csv = "date,currency,rate\n2026-12-01,USD,150\n2026-12-20,USD,155\n2027-01-05,USD,170\n2026-12-20,EUR,180";
  assert.deepEqual(tableQuote(csv, "USD", "2027-01-01"), { date: "2026-12-20", rate: 155 });
  assert.equal(tableQuote(csv, "GBP", "2027-01-01"), undefined);
  assert.equal(tableQuote('date,currency,rate\n2026-12-25,USD,"1,380.50"', "USD", "2027-01-01")?.rate, NaN);
});

test("外貨の会費は、レートと根拠を残して自国通貨で記録する", async () => {
  const fiscalYear = await fiscalYearNow();
  const id = await submit("community_membership", { title: "入会", communityName: "例の会", communityUrl: ["https://example.org", "https://example.org/join"], companyAgreement: "no", fee: 500, feeCurrency: "USD", startsOn: "2026-12-01", endsOn: "2027-11-30", purpose: "情報収集" });
  await approveAll(id);
  const base = { fiscalYear, category: "membership", title: "会費", amount: 500, currency: "USD", occurredOn: "2026-12-25", referenceNo: "AC-1", applicationId: id };
  await assert.rejects(createManualAmount(actorOf("sato"), { ...base, manualRate: { rate: 156.5, basis: " " } }), refuses("validation"));
  await createManualAmount(actorOf("sato"), { ...base, manualRate: { rate: 156.5, basis: "銀行の明細" } });
  const { items } = await listAmounts(actorOf("sato"), { applicationId: id });
  assert.equal(items[0].amount, 78250);
  assert.equal(items[0].currency, "JPY");
  assert.deepEqual([items[0].original?.amount, items[0].original?.currency, items[0].original?.rate], [500, "USD", 156.5]);
  assert.match(items[0].original?.rateSource ?? "", /銀行の明細/);
});

test("下書きを保存し直しても、付けた資料は残る", async () => {
  const file = await upload("tanaka");
  const { id } = await createApplication({ actor: actorOf("tanaka"), type: "event_talk", fiscalYear: await fiscalYearNow(), data: talk({ materialsReview: [file] }), submit: false });
  const before = await getApplication(actorOf("tanaka"), id);
  await saveApplication({ actor: actorOf("tanaka"), applicationId: id, fiscalYear: before.fiscalYear, data: { ...before.data, abstract: "直した概要" }, lockVersion: before.lockVersion });
  assert.deepEqual((await getApplication(actorOf("tanaka"), id)).data.materialsReview, [file]);
});

test("更新前の書式で作った申請は、1件のURLのまま提出と自動の判定ができる", async () => {
  const { id } = await createApplication({ actor: actorOf("tanaka"), type: "contribution", fiscalYear: await fiscalYearNow(), data: contribution(), submit: false });
  const snapshot = (await sql<{ form_snapshot: unknown }>("select form_snapshot from applications where id = $1", [id]))[0].form_snapshot as { schema: { properties: Record<string, unknown> }; ui: { fields: Record<string, { widget: string }> } };
  for (const key of ["repositoryUrl", "pullRequestUrl"]) {
    snapshot.schema.properties[key] = { type: "string", maxLength: 300 };
    snapshot.ui.fields[key].widget = "url";
  }
  snapshot.ui.fields.projectName.widget = "text";
  await sql("update applications set form_snapshot = $1::jsonb where id = $2", [JSON.stringify(snapshot), id]);
  await sql("update application_versions set data = $1::jsonb where application_id = $2", [JSON.stringify(contribution()), id]);
  const before = await getApplication(actorOf("tanaka"), id);
  await saveApplication({ actor: actorOf("tanaka"), applicationId: id, fiscalYear: before.fiscalYear, data: before.data, lockVersion: before.lockVersion });
  assert.equal((await getApplication(actorOf("tanaka"), id)).data.repositoryUrl, "https://example.com/queue-js");
  assert.equal((await previewRoute({ actor: actorOf("tanaka"), applicationId: id, data: before.data })).judgment.conditions.find((item) => item.key === "project")?.match, "not_listed");
  await transitionApplication({ actor: actorOf("tanaka"), applicationId: id, action: "submit", lockVersion: before.lockVersion + 1 });
});

test("仮のプロジェクトへの貢献は審査だけ進み、最後の承認は登録が承認された後にだけできる", async () => {
  const urls = ["https://github.com/example/new-tool", "https://github.com/example/new-tool-docs"];
  const id = await submit("contribution", contribution({ repositoryUrl: urls }));
  const step = async (user: "suzuki" | "sato", action: "approve" | "send_back" = "approve") => transitionApplication({ actor: actorOf(user), applicationId: id, action, comment: "", lockVersion: (await getApplication(actorOf(user), id)).lockVersion });
  assert.equal((await step("suzuki")).status, "ospo_review");
  const waiting = await getApplication(actorOf("sato"), id);
  await sql("update applications set workflow_snapshot = replace(workflow_snapshot, '\"to\":\"completed\"', '\"to\":\"approved\"') where id = $1", [id]);
  assert.equal((await getApplication(actorOf("sato"), id)).actions.some((item) => item.action === "approve"), false);
  await assert.rejects(step("sato"), refuses("provisional_project"));
  await sql("update applications set workflow_snapshot = replace(workflow_snapshot, '\"to\":\"approved\"', '\"to\":\"completed\"') where id = $1", [id]);
  assert.deepEqual([waiting.provisional, waiting.actions.map((item) => item.action)], [true, ["send_back", "reject"]]);
  await assert.rejects(step("sato"), refuses("provisional_project"));
  const register = async (repositoryUrl: string[]) => approveAll(await submit("project_registration", { title: "登録", projectName: "new-tool", repositoryUrl, license: "MIT", purpose: "業務で使う" }));
  await register(urls.slice(0, 1));
  await assert.rejects(step("sato"), refuses("provisional_project"));
  await register(urls);
  assert.equal((await getApplication(actorOf("sato"), id)).provisional, false);
  assert.equal((await step("sato")).status, "completed");
});

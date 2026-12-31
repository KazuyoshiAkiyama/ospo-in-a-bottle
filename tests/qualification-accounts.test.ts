// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadInquiryCategories, loadQualificationCatalog } from "../src/server/config";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { applyQualification, getQualificationRecord, listQualifications, qualificationChoices } from "../src/server/prereview";
import { ensureDemoQualificationProfiles, normalizeAccounts, updateQualificationProfile } from "../src/server/qualification-profile";
import { getSettings, updateSettings } from "../src/server/settings";
import { seedDemoTraining } from "../src/server/training";
import { actorOf } from "../src/server/users";
import { resetDb } from "./helpers";

test("資格のサービスと範囲は設定ファイルの日本語と英語で読める", () => {
  const catalog = loadQualificationCatalog();
  assert.deepEqual(
    catalog.platforms.map((item) => item.id),
    ["github", "gitlab", "huggingface", "npm", "pypi", "dockerhub", "other"],
  );
  assert.equal(catalog.platforms[0]?.label.ja, "GitHub");
  assert.equal(catalog.scopes.some((item) => item.label.en === "Business OSS Contribution"), true);
  assert.equal(loadInquiryCategories().some((item) => item.id === "cla_dco" && item.label.ja === "CLA・DCO"), true);
});

test("外部アカウントは種類と名前を検証し、プロフィールURLを補う", () => {
  const accounts = normalizeAccounts([{ platform: "github", handle: "@misaki-tanaka-dev", companyEmailLinked: true, claDcoLinked: true }]);
  assert.equal(accounts[0]?.handle, "misaki-tanaka-dev");
  assert.equal(accounts[0]?.profileUrl, "https://github.com/misaki-tanaka-dev");
  assert.throws(() => normalizeAccounts([{ platform: "unknown", handle: "misaki" }]));
});

test("資格の申請は複数の外部アカウントと範囲を保存する", async () => {
  await resetDb();
  await seedDemoTraining();
  const created = await applyQualification({
    actor: actorOf("tanaka"),
    note: "業務で貢献する",
    accountUsageConfirmed: true,
    scopes: ["business_contribution", "cla_dco"],
    accounts: [
      { platform: "github", handle: "misaki-tanaka-dev", companyEmailLinked: true, claDcoLinked: true },
      { platform: "huggingface", handle: "misaki-tanaka", companyEmailLinked: true, claDcoLinked: false },
    ],
  });
  const items = await listQualifications(actorOf("sato"));
  const item = items.find((row) => row.id === created.id);
  assert.ok(item);
  assert.deepEqual(item.scopes, ["business_contribution", "cla_dco"]);
  assert.equal(item.accounts.length, 2);
  assert.equal(item.accounts.some((account) => account.platform === "huggingface" && account.handle === "misaki-tanaka"), true);
  assert.equal(item.trainingState, "satisfied");
});

test("デモ利用者がいても資格が無い既存データには、3人分の資格とアカウントを足す", async () => {
  await resetDb();
  await ensureDemoQualificationProfiles();
  await ensureDemoQualificationProfiles();
  const rows = await sql<{ n: number }>("select count(*)::int as n from qualification_accounts");
  assert.equal(Number(rows[0]?.n), 6);
  const quals = await sql<{ n: number }>("select count(*)::int as n from qualifications");
  assert.equal(Number(quals[0]?.n), 3);
});

test("既存の資格にはデモのアカウントを重ねて足しても増えない", async () => {
  await resetDb();
  await seedDemoTraining();
  await applyQualification({ actor: actorOf("tanaka"), accountUsageConfirmed: true, note: "デモの資格" });
  await ensureDemoQualificationProfiles();
  await ensureDemoQualificationProfiles();
  const rows = await sql<{ n: number }>(
    `select count(*)::int as n from qualification_accounts a
     join qualifications q on q.id = a.qualification_id
     where q.developer_id = $1`,
    [actorOf("tanaka").id],
  );
  assert.equal(Number(rows[0]?.n), 2);
  const scopes = await sql<{ scopes: string[] }>("select scopes from qualifications where developer_id = $1", [actorOf("tanaka").id]);
  assert.equal(scopes[0]?.scopes.includes("business_contribution"), true);
});

test("自分の資格の範囲・アカウント・審査メモは、デモモード以外では審査の権限があっても変えられない", async () => {
  await resetDb();
  const accounts = [{ platform: "github", handle: "ren-sato-ospo" }];
  const { id } = await applyQualification({ actor: actorOf("sato"), scopes: ["cla_dco"], accounts, managerId: actorOf("suzuki").id });
  await sql("update qualifications set status = 'qualified' where id = $1", [id]);
  const change = async (key: "sato" | "yamada") =>
    updateQualificationProfile({
      actor: actorOf(key),
      qualificationId: id,
      scopes: ["cla_dco", "ai_publishing"],
      accounts,
      reviewNotes: `${key} の確認`,
      lockVersion: (await getQualificationRecord(actorOf("sato"), id)).lockVersion,
    });
  const demoMode = async (value: boolean) => updateSettings({ ...(await getSettings()), demoMode: value });

  await demoMode(false);
  await assert.rejects(() => change("sato"), (error: unknown) => error instanceof AppError && error.status === 403);
  assert.deepEqual((await getQualificationRecord(actorOf("sato"), id)).scopes, ["cla_dco"]);
  await change("yamada");
  await sql("update qualifications set status = 'returned' where id = $1", [id]);
  await change("sato");
  assert.equal((await getQualificationRecord(actorOf("sato"), id)).reviewNotes, "yamada の確認");

  await sql("update qualifications set status = 'qualified' where id = $1", [id]);
  await demoMode(true);
  await change("sato");
  assert.equal((await getQualificationRecord(actorOf("sato"), id)).reviewNotes, "sato の確認");
});

test("自分の資格の審査ボタンは、サーバーが受け付けるデモモードでだけ出る", async () => {
  await resetDb();
  const { id } = await applyQualification({ actor: actorOf("sato"), scopes: ["cla_dco"], managerId: actorOf("suzuki").id });
  await sql("update qualifications set status = 'ospo_review' where id = $1", [id]);
  const view = await getQualificationRecord(actorOf("sato"), id);
  const settings = await getSettings();
  const actions = (key: "sato" | "yamada", status: string, demoMode: boolean) =>
    qualificationChoices(actorOf(key), { ...view, status }, { ...settings, demoMode }).map((item) => item.action);
  assert.deepEqual(actions("sato", "ospo_review", false), []);
  assert.deepEqual(actions("sato", "draft", false), ["submit"]);
  assert.equal(actions("yamada", "ospo_review", false).includes("approve"), true);
  assert.equal(actions("sato", "ospo_review", true).includes("approve"), true);
});

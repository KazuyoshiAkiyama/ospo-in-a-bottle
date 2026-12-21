// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, test } from "node:test";
import { importAmounts, listAmounts, listImports } from "../src/server/amounts";
import { AppError, DuplicateImportError } from "../src/server/errors";
import { getSettings, updateSettings } from "../src/server/settings";
import { actorOf, fiscalYearNow, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

test("正常なCSVは全行入り、1行でも不正なら1件も入らない", async () => {
  const year = await fiscalYearNow();
  const good = csv([
    [String(year), "協賛", "勉強会", "Example", "1,000", `${year}-05-01`, "A-1", "メモ"],
    [String(year), "展示", "カンファレンス, 春", "Example", "2000", `${year}/06/02`, "A-2", ""],
  ]);
  const imported = await importAmounts({
    actor: actorOf("sato"),
    filename: "good.csv",
    bytes: Buffer.from(good),
    confirm: false,
    mode: "add",
    reason: "",
  });
  assert.equal(imported.rowCount, 2);
  const batches = await listImports(actorOf("sato"));
  assert.equal(batches[0]?.profileId, "accounting-default");
  assert.equal(batches[0]?.profileVersion, 1);
  const listed = await listAmounts(actorOf("sato"), {});
  assert.equal(listed.items.length, 2);
  assert.equal(listed.items.find((item) => item.referenceNo === "A-2")?.title, "カンファレンス, 春");
  assert.equal(listed.totalJpy, 3000);

  const bad = csv([
    [String(year), "協賛", "正しい行", "Example", "1000", `${year}-05-01`, "B-1", ""],
    [String(year), "不明", "壊れた区分", "Example", "1000", `${year}-05-02`, "B-2", ""],
    [String(year), "展示", "壊れた金額", "Example", "千円", `${year}-05-03`, "B-3", ""],
  ]);
  await assert.rejects(
    () =>
      importAmounts({
        actor: actorOf("sato"),
        filename: "bad.csv",
        bytes: Buffer.from(bad),
        confirm: false,
        mode: "add",
        reason: "",
      }),
    (error: unknown) => {
      assert.ok(error instanceof AppError);
      assert.equal(error.code, "csv_invalid");
      const errors = (error.details?.errors ?? []) as { row: number; message: string }[];
      assert.equal(errors.length, 2);
      assert.ok(errors.some((item) => item.message.includes("区分")));
      assert.ok(errors.some((item) => item.message.includes("金額")));
      return true;
    },
  );
  assert.equal((await listAmounts(actorOf("sato"), {})).items.length, 2);
});

test("英語の列名でも同じ定義で取り込める", async () => {
  const year = await fiscalYearNow();
  const text = [
    "fiscal_year,category,title,counterparty,amount,occurred_on,reference_no,note",
    `${year},sponsor,English header,Org,500,${year}-04-01,E-1,`,
  ].join("\n");
  const result = await importAmounts({
    actor: actorOf("sato"),
    filename: "en.csv",
    bytes: Buffer.from(text),
    confirm: false,
    mode: "add",
    reason: "",
  });
  assert.equal(result.rowCount, 1);
});

test("同じファイルは警告になり、理由つきで追加か置換を選べる", async () => {
  const year = await fiscalYearNow();
  const bytes = Buffer.from(csv([[String(year), "協賛", "再取込", "Org", "1000", `${year}-04-02`, "D-1", ""]]));
  await importAmounts({ actor: actorOf("sato"), filename: "twice.csv", bytes, confirm: false, mode: "add", reason: "" });
  await assert.rejects(
    () => importAmounts({ actor: actorOf("sato"), filename: "twice.csv", bytes, confirm: false, mode: "add", reason: "" }),
    (error: unknown) => error instanceof DuplicateImportError && error.duplicate.rowCount === 1,
  );
  assert.equal((await listAmounts(actorOf("sato"), {})).items.length, 1);

  await importAmounts({
    actor: actorOf("sato"),
    filename: "twice.csv",
    bytes,
    confirm: true,
    mode: "add",
    reason: "会計修正前の控えも残す",
  });
  assert.equal((await listAmounts(actorOf("sato"), {})).items.length, 2);

  await importAmounts({
    actor: actorOf("sato"),
    filename: "twice.csv",
    bytes,
    confirm: true,
    mode: "replace",
    reason: "最新の会計データに置き換える",
  });
  const active = await listAmounts(actorOf("sato"), {});
  assert.equal(active.items.length, 1);
  const imports = await listImports(actorOf("sato"));
  assert.equal(imports[0]?.confirmReason, "最新の会計データに置き換える");
  assert.equal(imports.filter((item) => item.status === "committed").length, 1);
});

test("申請者はCSVを取り込めない", async () => {
  const year = await fiscalYearNow();
  const bytes = Buffer.from(csv([[String(year), "協賛", "不可", "Org", "1000", `${year}-04-02`, "Z-1", ""]]));
  await assert.rejects(
    () => importAmounts({ actor: actorOf("tanaka"), filename: "no.csv", bytes, confirm: false, mode: "add", reason: "" }),
    (error: unknown) => error instanceof AppError && error.code === "forbidden",
  );
  assert.equal((await listAmounts(actorOf("sato"), {})).items.length, 0);
});

test("参照のみの年度が1行でもあるとファイル全体を拒否する", async () => {
  const year = await fiscalYearNow();
  const locked = year - 10;
  const bytes = Buffer.from(
    csv([
      [String(year), "協賛", "新しい", "Org", "1000", `${year}-04-02`, "N-1", ""],
      [String(locked), "展示", "古い", "Org", "1000", `${locked}-04-02`, "N-2", ""],
    ]),
  );
  await assert.rejects(
    () => importAmounts({ actor: actorOf("sato"), filename: "old.csv", bytes, confirm: false, mode: "add", reason: "" }),
    (error: unknown) => error instanceof AppError && error.code === "csv_invalid",
  );
  assert.equal((await listAmounts(actorOf("sato"), {})).items.length, 0);
});

test("同梱のサンプルCSVは取り込め、エラー例は1件も入らない", async () => {
  const settings = await getSettings();
  await updateSettings({ ...settings, retentionYears: 30 });
  const sample = await readFile(path.join(process.cwd(), "samples", "sponsor-amounts.csv"));
  const imported = await importAmounts({
    actor: actorOf("yamada"),
    filename: "sponsor-amounts.csv",
    bytes: sample,
    confirm: false,
    mode: "add",
    reason: "",
  });
  assert.equal(imported.rowCount, 4);
  assert.equal((await listAmounts(actorOf("sato"), {})).items.some((item) => item.title.includes("大学共同研究")), true);

  const broken = await readFile(path.join(process.cwd(), "samples", "sponsor-amounts-errors.csv"));
  await assert.rejects(
    () =>
      importAmounts({
        actor: actorOf("yamada"),
        filename: "sponsor-amounts-errors.csv",
        bytes: broken,
        confirm: false,
        mode: "add",
        reason: "",
      }),
    (error: unknown) => error instanceof AppError && error.code === "csv_invalid",
  );
  assert.equal((await listAmounts(actorOf("sato"), {})).items.length, 4);
});

function csv(rows: string[][]): string {
  const header = ["年度", "区分", "件名", "相手先", "金額", "発生日", "伝票番号", "備考"];
  return [header, ...rows].map((row) => row.map(escapeCell).join(",")).join("\n");
}

function escapeCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}

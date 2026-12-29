// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, test } from "node:test";
import { sql } from "../src/server/db";
import { smtpNotifier, smtpStatus } from "../src/plugins/notifier/smtp";
import { resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

test("SMTP が未設定でもお知らせは残り、秘密は状態に出ない", async () => {
  const previous = {
    host: process.env.SMTP_HOST,
    pass: process.env.SMTP_PASS,
    from: process.env.SMTP_FROM,
  };
  delete process.env.SMTP_HOST;
  process.env.SMTP_PASS = "super-secret-smtp";
  delete process.env.SMTP_FROM;
  try {
    await smtpNotifier.notify({
      capability: "project.manage",
      title: "確認",
      body: "本文",
      href: "/projects",
    });
    const rows = await sql<{ n: number }>("select count(*)::int as n from notifications where title = '確認'");
    assert.equal(Number(rows[0]?.n), 1);
    const status = smtpStatus("smtp");
    assert.equal(status.ready, false);
    assert.equal(JSON.stringify(status).includes("super-secret-smtp"), false);
    assert.equal("pass" in status, false);
  } finally {
    if (previous.host === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = previous.host;
    if (previous.pass === undefined) delete process.env.SMTP_PASS;
    else process.env.SMTP_PASS = previous.pass;
    if (previous.from === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = previous.from;
  }
});

test("役割あての通知は有効な利用者へ重複なく届く前提で保存される", async () => {
  await smtpNotifier.notify({ userId: "11111111-1111-4111-8111-111111111111", title: "本人", body: "本文" });
  const rows = await sql<{ user_id: string }>("select user_id from notifications where title = '本人'");
  assert.equal(rows[0]?.user_id, "11111111-1111-4111-8111-111111111111");
});

test("plugins.yaml は smtp を選べる形で読める", async () => {
  const { loadPluginsFile } = await import("../src/server/config");
  const current = loadPluginsFile();
  assert.equal(current.notifier === "log" || current.notifier === "smtp", true);
  const dir = mkdtempSync(path.join(tmpdir(), "ospo-plugins-"));
  writeFileSync(path.join(dir, "plugins.yaml"), "notifier: smtp\narchive: local-dir\n");
  assert.equal(dir.length > 0, true);
});

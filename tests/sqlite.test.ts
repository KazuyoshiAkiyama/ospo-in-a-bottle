// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { closeDatabase, pragmaValue, readyDatabase, sql } from "../src/server/db";

test("SQLite は WAL と外部キーと busy timeout を開いた直後に設定する", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ospo-sqlite-"));
  const previous = { db: process.env.OSPO_DB, path: process.env.OSPO_DB_PATH };
  delete process.env.OSPO_DB;
  process.env.OSPO_DB_PATH = path.join(dir, "ospo.sqlite");
  closeDatabase();
  try {
    await readyDatabase();
    assert.equal(pragmaValue("journal_mode").toLowerCase(), "wal");
    assert.equal(pragmaValue("foreign_keys"), "1");
    assert.equal(pragmaValue("busy_timeout"), "5000");
    assert.equal(pragmaValue("synchronous"), "1");
  } finally {
    closeDatabase();
    if (previous.db === undefined) delete process.env.OSPO_DB;
    else process.env.OSPO_DB = previous.db;
    if (previous.path === undefined) delete process.env.OSPO_DB_PATH;
    else process.env.OSPO_DB_PATH = previous.path;
    process.env.OSPO_DB = "memory";
    closeDatabase();
  }
});

test("移行は再実行しても増えず、再起動しても行が残る", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ospo-restart-"));
  const previous = { db: process.env.OSPO_DB, path: process.env.OSPO_DB_PATH };
  delete process.env.OSPO_DB;
  process.env.OSPO_DB_PATH = path.join(dir, "nested", "ospo.sqlite");
  closeDatabase();
  try {
    await readyDatabase();
    const first = await sql<{ n: number }>("select count(*) as n from schema_migrations");
    await readyDatabase();
    const second = await sql<{ n: number }>("select count(*) as n from schema_migrations");
    assert.equal(Number(second[0]?.n), Number(first[0]?.n));
    assert.equal(Number(first[0]?.n) >= 16, true);
    await sql("insert into users (id, email, name, role) values ($1, $2, $3, $4)", [
      "99999999-9999-4999-8999-999999999999",
      "persist@example.com",
      "Persist",
      "developer",
    ]);
    closeDatabase();
    await readyDatabase();
    const rows = await sql<{ email: string }>("select email from users where email = $1", ["persist@example.com"]);
    assert.equal(rows[0]?.email, "persist@example.com");
  } finally {
    closeDatabase();
    if (previous.db === undefined) delete process.env.OSPO_DB;
    else process.env.OSPO_DB = previous.db;
    if (previous.path === undefined) delete process.env.OSPO_DB_PATH;
    else process.env.OSPO_DB_PATH = previous.path;
    process.env.OSPO_DB = "memory";
    closeDatabase();
  }
});

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { safeNotify } from "../src/plugins";
import { closeDatabase, pragmaValue, readyDatabase, sql, withTransaction } from "../src/server/db";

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

test("トランザクションの中で外側の sql や別のトランザクションを待つと、止まらずに失敗し、変更は取り消される", { timeout: 5000 }, async () => {
  await sql("create table if not exists nested_probe (id text)");
  for (const inner of [() => sql("select 1"), () => withTransaction(async () => {}), () => safeNotify({ title: "x", body: "x" })]) {
    await assert.rejects(
      withTransaction(async (tx) => {
        await tx.query("insert into nested_probe values ('x')");
        await inner();
      }),
      /inside withTransaction/,
    );
  }
  assert.deepEqual(await sql("select id from nested_probe"), []);
  await sql("drop table nested_probe");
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

for (const [name, args] of [
  ["アプリ", ["--import", "tsx", "--input-type=module", "-e", 'const { readyDatabase } = await import("./src/server/db.ts"); process.stdin.once("data", () => readyDatabase().then(() => process.exit(0))); console.log("ready");']],
] as const) {
  test(`移行前の同じDBを複数のプロセスが同時に開いても、${name}はどれも失敗しない`, { timeout: 60_000 }, async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "ospo-parallel-")), "ospo.sqlite");
    const children = Array.from({ length: 8 }, () => {
      const child = spawn(process.execPath, args, { env: { ...process.env, OSPO_DB: "", OSPO_DB_PATH: file } });
      let errors = "";
      child.stderr.on("data", (chunk) => (errors += String(chunk)));
      return {
        child,
        ready: new Promise((resolve) => child.stdout.once("data", resolve)),
        done: new Promise<string>((resolve) => child.on("close", (code) => resolve(code === 0 ? "ok" : (/Error: .*/.exec(errors)?.[0] ?? errors)))),
      };
    });
    await Promise.all(children.map((item) => item.ready));
    for (const { child } of children) child.stdin.write("go\n");
    assert.deepEqual(await Promise.all(children.map((item) => item.done)), children.map(() => "ok"));
    const db = new DatabaseSync(file);
    assert.deepEqual(
      db.prepare("select name from schema_migrations order by name").all().map((row) => row.name),
      readdirSync("db/migrations").filter((item) => item.endsWith(".sql")).sort(),
    );
    db.close();
  });
}

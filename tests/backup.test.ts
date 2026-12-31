// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BackupPanel } from "../components/backup-panel";
import { replicaDestination } from "../src/server/backup";
import { messages } from "../src/shared/messages";

const bundle = path.resolve("dist", "ospo.mjs");
let dir = "";
let file = "";

function ospo(...args: string[]) {
  return spawnSync(process.execPath, [bundle, ...args], { cwd: dir, env: { ...process.env, OSPO_DB: "", OSPO_DB_PATH: file }, encoding: "utf8" });
}

function open<T>(target: string, use: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(target);
  try {
    return use(db);
  } finally {
    db.close();
  }
}

const notes = (target: string) => open(target, (db) => db.prepare("select body from notes order by body").all().map((row) => row.body));
const migration = (name: string, sql: string) => writeFileSync(path.join(dir, "db", "migrations", name), sql);
const copies = () => readdirSync(path.join(dir, "backups")).sort();

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "ospo-backup-"));
  file = path.join(dir, "ospo.sqlite");
  cpSync("db", path.join(dir, "db"), { recursive: true });
  assert.equal(ospo("migrate").status, 0);
  open(file, (db) => db.exec("create table notes (body text); insert into notes values ('before')"));
});

test("更新の前のコピーから、更新前の内容へ戻せる", () => {
  assert.equal(existsSync(path.join(dir, "backups")), false);
  migration("900_change.sql", "delete from notes;\n");
  const updated = ospo("migrate");
  assert.equal(updated.status, 0, updated.stderr);
  assert.deepEqual(notes(file), []);
  assert.match(ospo("restore").stdout, /before-900_change\.sqlite/);
  const restored = ospo("restore", "before-900_change.sqlite");
  assert.equal(restored.status, 0, restored.stderr);
  assert.deepEqual(notes(file), ["before"]);
});

test("失敗する更新を何度繰り返しても、最初のコピーが残る", () => {
  migration("900_change.sql", "insert into notes values ('changed');\n");
  migration("901_broken.sql", "insert into missing values (1);\n");
  for (let start = 0; start < 7; start += 1) assert.notEqual(ospo("migrate").status, 0);
  assert.deepEqual(copies(), ["before-900_change.sqlite", "before-901_broken.sqlite"]);
  assert.deepEqual(notes(path.join(dir, "backups", "before-900_change.sqlite")), ["before"]);
});

test("コピーを書けなければ更新しない", () => {
  writeFileSync(path.join(dir, "backups"), "");
  migration("900_change.sql", "delete from notes;\n");
  assert.notEqual(ospo("migrate").status, 0);
  assert.deepEqual(notes(file), ["before"]);
});

test("強制終了で WAL に残った行も、戻す前のデータベースとして残る", async () => {
  migration("900_change.sql", "delete from notes;\n");
  assert.equal(ospo("migrate").status, 0);
  const script = `const { DatabaseSync } = await import("node:sqlite"); const db = new DatabaseSync(${JSON.stringify(file)});
    db.exec("pragma journal_mode = wal; insert into notes values ('in wal')"); console.log("ready"); setInterval(() => {}, 1000);`;
  const child = spawn(process.execPath, ["--input-type=module", "-e", script], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve) => child.stdout.once("data", resolve));

  const refused = ospo("restore", "before-900_change.sqlite");
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /in use/);
  assert.deepEqual(notes(file), ["in wal"]);

  const closed = new Promise((resolve) => child.once("close", resolve));
  child.kill("SIGKILL");
  await closed;
  assert.equal(existsSync(`${file}-wal`), true);
  assert.equal(ospo("restore", "before-900_change.sqlite").status, 0);
  assert.deepEqual(notes(file), ["before"]);
  const replaced = copies().find((name) => name.startsWith("replaced-"));
  assert.deepEqual(notes(path.join(dir, "backups", String(replaced))), ["in wal"]);
  assert.equal(ospo("restore", String(replaced)).status, 0);
  assert.deepEqual(notes(file), ["in wal"]);
});

test("壊れたコピーと空のコピーでは、今のデータベースを置き換えない", () => {
  writeFileSync(path.join(dir, "empty.sqlite"), "");
  writeFileSync(path.join(dir, "broken.sqlite"), "not a database, only text that is long enough to be read as a header");
  for (const name of ["empty.sqlite", "broken.sqlite", "missing.sqlite"]) assert.equal(ospo("restore", name).status, 1, name);
  assert.deepEqual(notes(file), ["before"]);
});

test("壊れたデータベースも、コピーへ置き換えられる", () => {
  migration("900_change.sql", "delete from notes;\n");
  assert.equal(ospo("migrate").status, 0);
  writeFileSync(file, "x".repeat(8192));
  const restored = ospo("restore", "before-900_change.sqlite");
  assert.equal(restored.status, 0, restored.stderr);
  assert.deepEqual(notes(file), ["before"]);
});

test("複製先が同じディスクのときだけ、Litestream のログに警告が出て、設定画面にも出る", () => {
  const box = mkdtempSync(path.join(tmpdir(), "ospo-litestream-"));
  for (const folder of ["data", "backup", "bin"]) mkdirSync(path.join(box, folder));
  writeFileSync(path.join(box, "bin/litestream"), "#!/bin/sh\n", { mode: 0o755 });
  const script = readFileSync("deploy/litestream/run.sh", "utf8").replaceAll("/data", `${box}/data`).replaceAll("/backup", `${box}/backup`);
  const run = (bucket: string) => spawnSync("sh", ["-c", script], { env: { PATH: `${box}/bin:${process.env.PATH}`, LITESTREAM_BUCKET: bucket } as unknown as NodeJS.ProcessEnv, encoding: "utf8" });
  const panel = (locale: "ja" | "en") =>
    renderToStaticMarkup(createElement(BackupPanel, { destination: replicaDestination(path.join(box, "data/ospo.sqlite")), copies: [], m: messages(locale), locale }));
  const local = run("");
  assert.equal(local.status, 0, local.stderr);
  assert.match(local.stderr, /WARNING: the replica is on the same disk/);
  assert.match(panel("ja"), /class="error">複製先がデータベースと同じディスクです/);
  assert.match(panel("en"), /class="error">The copy of the database is on the same disk/);
  const remote = run("bucket");
  assert.equal(remote.status, 0, remote.stderr);
  assert.equal(remote.stderr, "");
  assert.doesNotMatch(panel("ja"), /class="error"/);
});

test("設定画面は、run.sh が書く複製先をすべて区別する", () => {
  const written = [...readFileSync("deploy/litestream/run.sh", "utf8").matchAll(/destination=([\w-]+)/g)].map((match) => match[1]);
  assert.equal(written.length, 3);
  for (const destination of written) {
    writeFileSync(path.join(dir, "replica-destination"), `${destination}\n`);
    assert.equal(replicaDestination(file), destination);
  }
});

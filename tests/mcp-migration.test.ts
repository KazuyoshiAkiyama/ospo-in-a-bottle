// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";

const root = process.cwd();
const source = path.join(root, "db", "migrations");

function applied(file: string): string[] {
  const db = new DatabaseSync(file);
  try {
    return (db.prepare("select name from schema_migrations order by name").all() as { name: string }[]).map((row) => row.name);
  } finally {
    db.close();
  }
}

function tableExists(file: string, table: string): boolean {
  const db = new DatabaseSync(file);
  try {
    return db.prepare("select count(*) as n from sqlite_master where type = 'table' and name = ?").get(table)!.n === 1;
  } finally {
    db.close();
  }
}

/** Runs the real command-line migration runner against a copied migrations folder. */
function runMigrate(dir: string, dbFile: string): void {
  const result = spawnSync(process.execPath, [path.join(dir, "scripts", "migrate.mjs")], {
    cwd: dir,
    env: { ...process.env, OSPO_DB_PATH: dbFile, OSPO_DB: "" },
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
}

const laterFeatures: Record<string, string> = {
  "018_feature_a.sql": "create table if not exists feature_a (id text primary key);\n",
  "019_feature_b.sql": "alter table users add column feature_b_note text;\n",
  "020_feature_c.sql": "create table if not exists feature_c (id text primary key, user_id text references users (id));\n",
};

test("024 can land before 018-023: on a fresh database and on an already upgraded database", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ospo-mcp-migrate-"));
  try {
    mkdirSync(path.join(dir, "db", "migrations"), { recursive: true });
    mkdirSync(path.join(dir, "scripts"), { recursive: true });
    // The runner locates db/migrations relative to its own file, so run a copy inside the temp folder.
    copyFileSync(path.join(root, "scripts", "migrate.mjs"), path.join(dir, "scripts", "migrate.mjs"));
    const all = readdirSync(source).filter((name) => name.endsWith(".sql")).sort();
    const base = all.filter((name) => name < "018");
    const mine = all.filter((name) => name >= "024");
    assert.equal(mine.includes("024_mcp_tokens.sql"), true);
    const copy = (name: string) => copyFileSync(path.join(source, name), path.join(dir, "db", "migrations", name));

    // Fresh database where 024 is present but 018-023 are not yet on main.
    for (const name of [...base, ...mine]) copy(name);
    const fresh = path.join(dir, "fresh.sqlite");
    runMigrate(dir, fresh);
    assert.equal(tableExists(fresh, "mcp_tokens"), true);

    // Database already upgraded through 017, then 024 arrives.
    const upgraded = path.join(dir, "upgraded.sqlite");
    for (const name of mine) rmSync(path.join(dir, "db", "migrations", name));
    runMigrate(dir, upgraded);
    assert.equal(tableExists(upgraded, "mcp_tokens"), false);
    for (const name of mine) copy(name);
    runMigrate(dir, upgraded);
    assert.equal(tableExists(upgraded, "mcp_tokens"), true);
    const db = new DatabaseSync(upgraded);
    db.function("now", () => new Date().toISOString());
    db.exec("insert into users (id, email, name, role) values ('u-mig', 'mig@example.com', 'Migration User', 'developer')");
    db.prepare(
      "insert into mcp_tokens (id, user_id, name, token_hash, token_hint, scope, expires_at) values ('t1', 'u-mig', 'kept', 'hash-kept', 'ospo_mcp_xxxx…', 'read', '2099-01-01')",
    ).run();
    db.close();

    // Later, 018-020 land on main after 024 was applied.
    for (const [name, sqlText] of Object.entries(laterFeatures)) {
      writeFileSync(path.join(dir, "db", "migrations", name), sqlText);
    }
    for (const file of [fresh, upgraded]) {
      runMigrate(dir, file);
      const names = applied(file);
      for (const name of Object.keys(laterFeatures)) assert.equal(names.includes(name), true, `${name} applied after 024`);
      for (const name of mine) assert.equal(names.filter((item) => item === name).length, 1);
      assert.equal(tableExists(file, "feature_a"), true);
      assert.equal(tableExists(file, "feature_c"), true);
      runMigrate(dir, file);
    }
    const check = new DatabaseSync(upgraded);
    const kept = check.prepare("select name from mcp_tokens where id = 't1'").get() as { name: string };
    assert.equal(kept.name, "kept");
    check.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

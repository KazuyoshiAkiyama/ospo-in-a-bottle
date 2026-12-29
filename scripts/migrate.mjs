// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { accessSync, constants, mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const SQLITE_BUSY = 5;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function shiftIso(spec, direction) {
  const match = /^(\d+)\s+(minute|minutes|day|days|month|months)$/i.exec(spec.trim());
  if (!match) throw new Error(`unsupported interval ${spec}`);
  const amount = Number(match[1]) * direction;
  const unit = match[2].toLowerCase();
  const date = new Date();
  if (unit.startsWith("minute")) date.setUTCMinutes(date.getUTCMinutes() + amount);
  else if (unit.startsWith("day")) date.setUTCDate(date.getUTCDate() + amount);
  else date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString();
}

function databasePath() {
  if (process.env.OSPO_DB === "memory") return ":memory:";
  const configured = process.env.OSPO_DB_PATH?.trim();
  if (configured) return configured;
  if (process.env.OSPO_IN_CONTAINER === "1") return "/data/ospo.sqlite";
  const local = path.join(root, "data", "ospo.sqlite");
  try {
    mkdirSync(path.dirname(local), { recursive: true });
    accessSync(path.dirname(local), constants.W_OK);
    return local;
  } catch {
    return path.join("/tmp", "ospo", "ospo.sqlite");
  }
}

function splitSql(sql) {
  const parts = [];
  let current = "";
  let depth = 0;
  for (const line of sql.split("\n")) {
    current += `${line}\n`;
    if (/\bbegin\b/i.test(line)) depth += 1;
    if (/\bend\b/i.test(line)) depth = Math.max(0, depth - 1);
    if (depth === 0 && line.trim().endsWith(";")) {
      const statement = current.trim().replace(/;$/, "").trim();
      if (statement.replace(/--.*$/gm, "").trim()) parts.push(statement);
      current = "";
    }
  }
  const tail = current.trim().replace(/;$/, "").trim();
  if (tail.replace(/--.*$/gm, "").trim()) parts.push(tail);
  return parts;
}

function columnExists(db, table, column) {
  return db.prepare(`pragma table_info(${table})`).all().some((row) => row.name === column);
}

/** SQLite does not apply busy_timeout when several processes change a new file to WAL. */
function enableWal(db) {
  for (let tries = 1; ; tries += 1) {
    try {
      db.exec("pragma journal_mode = WAL");
      return;
    } catch (error) {
      if (tries === 100 || error.errcode !== SQLITE_BUSY) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

export async function migrate() {
  const file = databasePath();
  if (file !== ":memory:") mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.function("now", () => new Date().toISOString());
  db.function("ago", (spec) => shiftIso(String(spec), -1));
  db.function("ahead", (spec) => shiftIso(String(spec), 1));
  db.exec("pragma busy_timeout = 5000");
  enableWal(db);
  db.exec("pragma synchronous = NORMAL");
  db.exec("pragma foreign_keys = ON");
  db.exec("create table if not exists schema_migrations (name text primary key, applied_at text not null default (''))");
  const done = new Set(db.prepare("select name from schema_migrations").all().map((row) => row.name));
  const files = readdirSync(path.join(root, "db", "migrations")).filter((name) => name.endsWith(".sql")).sort();
  if (files.length === 0) throw new Error("migrations are missing");
  for (const name of files.filter((item) => !done.has(item))) {
    const migration = readFileSync(path.join(root, "db", "migrations", name), "utf8");
    db.exec("begin immediate");
    try {
      // Another process may have applied it since the list was read.
      if (db.prepare("select 1 from schema_migrations where name = ?").get(name)) {
        db.exec("commit");
        continue;
      }
      for (const statement of splitSql(migration)) {
        const body = statement.replace(/^\s*--.*$/gm, "").trim();
        if (!body) continue;
        const add = /^alter\s+table\s+(\w+)\s+add\s+column\s+(?:if\s+not\s+exists\s+)?(\w+)/i.exec(body);
        if (add && columnExists(db, add[1], add[2])) continue;
        db.exec(add ? body.replace(/\bif\s+not\s+exists\b/i, "") : statement);
      }
      db.prepare("insert into schema_migrations (name, applied_at) values (?, ?)").run(name, new Date().toISOString());
      db.exec("commit");
      console.log(`migrate: applied ${name}`);
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
  }
  db.close();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  migrate().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}

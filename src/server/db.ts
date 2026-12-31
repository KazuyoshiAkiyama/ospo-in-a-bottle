// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AsyncLocalStorage } from "node:async_hooks";
import { accessSync, constants, mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { copyBeforeMigration } from "./backup";
import { bindParams, shiftIso, toSqlite } from "./sqlite-sql";

const SQLITE_BUSY = 5;

type Row = Record<string, unknown>;

export type Queryable = {
  query<T = Row>(text: string, params?: unknown[]): Promise<T[]>;
};

const cache = globalThis as unknown as {
  sqlite?: DatabaseSync;
  sqlitePath?: string;
  dbReady?: Promise<void>;
  dbQueue?: Promise<unknown>;
  dbTransaction?: AsyncLocalStorage<{ open: boolean }>;
};

const transaction = (cache.dbTransaction ??= new AsyncLocalStorage());

function building(): boolean {
  return process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
}

export function databasePath(): string {
  if (process.env.OSPO_DB === "memory") return ":memory:";
  const configured = process.env.OSPO_DB_PATH?.trim();
  if (configured) return configured;
  if (process.env.OSPO_IN_CONTAINER === "1") return "/data/ospo.sqlite";
  const local = path.join(process.cwd(), "data", "ospo.sqlite");
  try {
    mkdirSync(path.dirname(local), { recursive: true });
    accessSync(path.dirname(local), constants.W_OK);
    return local;
  } catch {
    return path.join("/tmp", "ospo", "ospo.sqlite");
  }
}

export async function sql<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  if (!building()) await readyDatabase();
  return enqueue(() => queryNow<T>(text, params));
}

export async function withTransaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
  if (!building()) await readyDatabase();
  return enqueue(async () => {
    const db = openDatabase();
    db.exec("begin immediate");
    const tx: Queryable = {
      query: async <T = Row>(text: string, params: unknown[] = []) => queryNow<T>(text, params),
    };
    const current = { open: true };
    try {
      const result = await transaction.run(current, () => fn(tx));
      db.exec("commit");
      return result;
    } catch (error) {
      db.exec("rollback");
      throw error;
    } finally {
      current.open = false;
    }
  });
}

export async function migrateSqlite(): Promise<void> {
  const db = openDatabase();
  applyMigrations(db);
}

export async function readyDatabase(): Promise<void> {
  if (building()) return;
  cache.dbReady ??= Promise.resolve()
    .then(() => {
      applyMigrations(openDatabase());
    })
    .catch((error: unknown) => {
      cache.dbReady = undefined;
      throw error;
    });
  await cache.dbReady;
}

export function closeDatabase(): void {
  cache.sqlite?.close();
  cache.sqlite = undefined;
  cache.sqlitePath = undefined;
  cache.dbReady = undefined;
}

export function pragmaValue(name: string): string {
  const row = openDatabase().prepare(`pragma ${name}`).get() as Record<string, unknown> | undefined;
  const value = row ? Object.values(row)[0] : "";
  return String(value ?? "");
}

export function assertOutsideTransaction(): void {
  // A query would wait for the transaction that waits for it, and stop every later query.
  if (transaction.getStore()?.open) throw new Error("inside withTransaction, use its tx for every query, and send notifications after it");
}

function enqueue<T>(fn: () => T | Promise<T>): Promise<T> {
  assertOutsideTransaction();
  const run = (cache.dbQueue ?? Promise.resolve()).then(fn, fn);
  cache.dbQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function queryNow<T>(text: string, params: unknown[]): T[] {
  const translated = bindParams(toSqlite(text), params);
  const statement = openDatabase().prepare(translated.sql);
  const rows = statement.all(...(translated.params as never[])) as T[];
  return rows.map((row) => reviveJson(row) as T);
}

function openDatabase(): DatabaseSync {
  const file = databasePath();
  if (cache.sqlite && cache.sqlitePath === file) return cache.sqlite;
  if (cache.sqlite) cache.sqlite.close();
  if (file !== ":memory:") mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.function("now", () => new Date().toISOString());
  db.function("ago", (spec) => shiftIso(String(spec), -1));
  db.function("ahead", (spec) => shiftIso(String(spec), 1));
  db.exec("pragma busy_timeout = 5000");
  enableWal(db);
  db.exec("pragma synchronous = NORMAL");
  db.exec("pragma foreign_keys = ON");
  cache.sqlite = db;
  cache.sqlitePath = file;
  return db;
}

/** SQLite does not apply busy_timeout when several processes change a new file to WAL. */
function enableWal(db: DatabaseSync): void {
  for (let tries = 1; ; tries += 1) {
    try {
      db.exec("pragma journal_mode = WAL");
      return;
    } catch (error) {
      if (tries === 100 || (error as { errcode?: number }).errcode !== SQLITE_BUSY) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

function applyMigrations(db: DatabaseSync): void {
  db.exec("create table if not exists schema_migrations (name text primary key, applied_at text not null default (''))");
  const done = new Set(
    (db.prepare("select name from schema_migrations").all() as { name: string }[]).map((row) => row.name),
  );
  const pending = migrationFiles().filter((name) => !done.has(name));
  if (pending[0] && done.size > 0 && databasePath() !== ":memory:") {
    console.log(`database: copied to ${copyBeforeMigration(db, databasePath(), pending[0])}`);
  }
  for (const file of pending) {
    const migration = readMigration(file);
    db.exec("begin immediate");
    try {
      // Another process may have applied it since the list was read.
      if (!db.prepare("select 1 from schema_migrations where name = ?").get(file)) {
        execMigration(db, migration);
        db.prepare("insert into schema_migrations (name, applied_at) values (?, ?)").run(file, new Date().toISOString());
      }
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
  }
}

function execMigration(db: DatabaseSync, migration: string): void {
  for (const statement of splitSql(migration)) {
    const body = statement.replace(/^\s*--.*$/gm, "").trim();
    if (!body) continue;
    const add = /^alter\s+table\s+(\w+)\s+add\s+column\s+(?:if\s+not\s+exists\s+)?(\w+)/i.exec(body);
    if (add && columnExists(db, add[1], add[2])) continue;
    db.exec(add ? body.replace(/\bif\s+not\s+exists\b/i, "") : statement);
  }
}

function columnExists(db: DatabaseSync, table: string, column: string): boolean {
  const rows = db.prepare(`pragma table_info(${table})`).all() as { name: string }[];
  return rows.some((row) => row.name === column);
}

function splitSql(sql: string): string[] {
  const parts: string[] = [];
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

function migrationFiles(): string[] {
  const dir = path.join(process.cwd(), "db", "migrations");
  let files: string[] = [];
  try {
    files = readdirSync(dir).filter((file) => file.endsWith(".sql")).sort();
  } catch {
    files = [];
  }
  if (files.length === 0) throw new Error("migrations are missing");
  return files;
}

function readMigration(file: string): string {
  return readFileSync(path.join(process.cwd(), "db", "migrations", file), "utf8");
}

function reviveJson<T>(row: T): T {
  if (!row || typeof row !== "object") return row;
  const next: Record<string, unknown> = { ...(row as Record<string, unknown>) };
  for (const [key, value] of Object.entries(next)) {
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (!(trimmed.startsWith("{") || trimmed.startsWith("["))) continue;
    try {
      next[key] = JSON.parse(trimmed) as unknown;
    } catch {
      // Leave ordinary text that only looks like JSON.
    }
  }
  return next as T;
}

export function asIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? "");
}

export function asText(value: unknown): string {
  if (value instanceof Date) {
    const year = value.getUTCFullYear();
    const month = String(value.getUTCMonth() + 1).padStart(2, "0");
    const day = String(value.getUTCDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  return String(value ?? "").slice(0, 10);
}

export function asNumber(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  return Number(value);
}

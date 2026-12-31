// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const KEEP = 5;
const SQLITE_BUSY = 5;
const SQLITE_CORRUPT = 11;
const SQLITE_NOTADB = 26;

export type DatabaseCopy = { name: string; bytes: number; createdAt: string };

function copiesDirectory(databaseFile: string): string {
  return path.join(path.dirname(path.resolve(databaseFile)), "backups");
}

export function copyBeforeMigration(db: DatabaseSync, databaseFile: string, firstPending: string): string {
  const directory = copiesDirectory(databaseFile);
  mkdirSync(directory, { recursive: true });
  const target = path.join(directory, `before-${firstPending.replace(/\.sql$/, "")}.sqlite`);
  const partial = `${target}.${process.pid}.partial`;
  rmSync(partial, { force: true });
  db.prepare("vacuum into ?").run(partial);
  if (copiedAfterMigration(partial, firstPending)) rmSync(partial);
  else renameSync(partial, target);
  prune(directory, "before-");
  return target;
}

export function listDatabaseCopies(databaseFile: string): DatabaseCopy[] {
  const directory = copiesDirectory(databaseFile);
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => name.endsWith(".sqlite"))
    .map((name) => ({ name, stat: statSync(path.join(directory, name)) }))
    .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)
    .map(({ name, stat }) => ({ name, bytes: stat.size, createdAt: stat.mtime.toISOString() }));
}

function copiedAfterMigration(file: string, migration: string): boolean {
  const copy = new DatabaseSync(file, { readOnly: true });
  try {
    return copy.prepare("select 1 from schema_migrations where name = ?").get(migration) !== undefined;
  } finally {
    copy.close();
  }
}

function prune(directory: string, prefix: string): void {
  const names = listDatabaseCopies(path.join(directory, "..", "ospo.sqlite")).filter((copy) => copy.name.startsWith(prefix));
  for (const { name } of names.slice(KEEP)) rmSync(path.join(directory, name), { force: true });
}

export function restoreDatabase(databaseFile: string, copy: string): string | null {
  const source = existsSync(copy) ? copy : path.join(copiesDirectory(databaseFile), path.basename(copy));
  if (!existsSync(source)) throw new Error(`no such copy: ${copy}`);
  assertUsable(source);
  const directory = copiesDirectory(databaseFile);
  mkdirSync(directory, { recursive: true });
  const partial = `${databaseFile}.partial`;
  rmSync(partial, { force: true });
  copyWithWal(source, partial);
  let replaced: string | null = null;
  if (existsSync(databaseFile)) {
    try {
      closeForReplacement(databaseFile);
    } catch (error) {
      rmSync(partial, { force: true });
      throw error;
    }
    replaced = path.join(directory, `replaced-${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`);
    renameSync(databaseFile, replaced);
  }
  for (const suffix of ["-wal", "-shm"]) {
    if (!existsSync(databaseFile + suffix)) continue;
    if (replaced) renameSync(databaseFile + suffix, replaced + suffix);
    else rmSync(databaseFile + suffix);
  }
  renameSync(partial, databaseFile);
  return replaced;
}

function copyWithWal(source: string, target: string): void {
  const db = new DatabaseSync(source, { readOnly: true });
  try {
    db.prepare("vacuum into ?").run(target);
  } finally {
    db.close();
  }
}

function assertUsable(file: string): void {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const [row] = db.prepare("pragma integrity_check").all() as { integrity_check: string }[];
    if (row?.integrity_check !== "ok") throw new Error(`the copy is damaged: ${row?.integrity_check}`);
    const { n } = db.prepare("select count(*) as n from schema_migrations").get() as { n: number };
    if (n === 0) throw new Error("the copy is empty");
  } finally {
    db.close();
  }
}

/** Leaving WAL needs every other connection closed, so this fails while the app or Litestream runs. */
function closeForReplacement(file: string): void {
  const db = new DatabaseSync(file);
  try {
    db.exec("pragma journal_mode = delete");
  } catch (error) {
    const code = ((error as { errcode?: number }).errcode ?? 0) & 0xff;
    if (code === SQLITE_BUSY) throw new Error("the database is in use. Stop the app and litestream first");
    if (code !== SQLITE_CORRUPT && code !== SQLITE_NOTADB) throw error;
  } finally {
    db.close();
  }
}

export type ReplicaDestination = "s3" | "directory" | "same-disk" | "unknown";

export function replicaDestination(databaseFile: string): ReplicaDestination {
  try {
    const value = readFileSync(path.join(path.dirname(path.resolve(databaseFile)), "replica-destination"), "utf8").trim();
    return value === "s3" || value === "directory" || value === "same-disk" ? value : "unknown";
  } catch {
    return "unknown";
  }
}

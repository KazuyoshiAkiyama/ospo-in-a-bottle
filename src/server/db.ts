import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";

type Row = Record<string, unknown>;

export type Queryable = {
  query<T = Row>(text: string, params?: unknown[]): Promise<T[]>;
};

type LocalDb = {
  query<T>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
  exec(text: string): Promise<unknown>;
  transaction<T>(fn: (tx: LocalDb) => Promise<T>): Promise<T>;
  close(): Promise<void>;
};

const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbLocal?: Promise<LocalDb>;
  dbReady?: Promise<void>;
};

function building(): boolean {
  return (
    process.env.npm_lifecycle_event === "build" ||
    process.env.NEXT_PHASE === "phase-production-build"
  );
}

function localDataDir(): string | undefined {
  if (process.env.OSPO_DB === "memory" || process.env.NODE_ENV === "production") return undefined;
  return ".pglite";
}

export function usingPostgres(): boolean {
  return databaseUrl !== "" && process.env.OSPO_DB !== "memory";
}

function assertRuntimeDatabase(): void {
  if (databaseUrl !== "" && process.env.OSPO_DB !== "memory") return;
  if (published && !building()) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
}

export async function sql<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  if (!building()) await readyDatabase();
  const db = await connection();
  return db.query<T>(text, params);
}

export async function withTransaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
  if (!building()) await readyDatabase();
  assertRuntimeDatabase();
  if (usingPostgres()) {
    const pool = poolOrThrow();
    const client = await pool.connect();
    try {
      await client.query("begin");
      const tx: Queryable = {
        query: async <T = Row>(text: string, params: unknown[] = []) => (await client.query(text, params)).rows as T[],
      };
      const result = await fn(tx);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }
  const db = await localOrThrow();
  return db.transaction(async (tx) =>
    fn({
      query: async <T = Row>(text: string, params: unknown[] = []) => (await tx.query<T>(text, params)).rows,
    }),
  );
}

async function connection(): Promise<Queryable> {
  assertRuntimeDatabase();
  if (usingPostgres()) {
    const pool = poolOrThrow();
    return {
      query: async <T = Row>(text: string, params: unknown[] = []) => (await pool.query(text, params)).rows as T[],
    };
  }
  const db = await localOrThrow();
  return {
    query: async <T = Row>(text: string, params: unknown[] = []) => (await db.query<T>(text, params)).rows,
  };
}

function poolOrThrow(): pg.Pool {
  cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
  return cache.dbPool;
}

async function localOrThrow(): Promise<LocalDb> {
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return cache.dbLocal;
}

async function startLocal(): Promise<LocalDb> {
  const mod = (await import("@electric-sql/pglite")) as unknown as { PGlite: new (dataDir?: string) => LocalDb };
  const db = new mod.PGlite(localDataDir());
  try {
    await migrateLocal(db);
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}

async function migrateLocal(db: LocalDb): Promise<void> {
  await db.exec("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const done = new Set(
    (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name),
  );
  const files = await migrationFiles();
  for (const file of files.filter((name) => !done.has(name))) {
    const migration = await readFile(path.join(process.cwd(), "migrations", file), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(migration);
      await tx.query("insert into schema_migrations (name) values ($1)", [file]);
    });
  }
}

export async function migratePostgres(): Promise<void> {
  if (!usingPostgres()) return;
  const pool = poolOrThrow();
  const client = await pool.connect();
  try {
    await client.query("set lock_timeout = '60s'");
    await client.query("select pg_advisory_lock(7272741)");
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (await client.query("select name from schema_migrations")).rows.map((row: { name: string }) => row.name),
    );
    for (const file of (await migrationFiles()).filter((name) => !done.has(name))) {
      const migration = await readFile(path.join(process.cwd(), "migrations", file), "utf8");
      await client.query("begin");
      try {
        await client.query(migration);
        await client.query("insert into schema_migrations (name) values ($1)", [file]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    await client.query("select pg_advisory_unlock(7272741)").catch(() => undefined);
    client.release();
  }
}

async function migrationFiles(): Promise<string[]> {
  const files = (await readdir(path.join(process.cwd(), "migrations")).catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
  if (files.length === 0) throw new Error("migrations are missing");
  return files;
}

export async function readyDatabase(): Promise<void> {
  if (building()) return;
  cache.dbReady ??= (async () => {
    if (usingPostgres()) await migratePostgres();
    else await localOrThrow();
  })().catch((error: unknown) => {
    cache.dbReady = undefined;
    throw error;
  });
  await cache.dbReady;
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

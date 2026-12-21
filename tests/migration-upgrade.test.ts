import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

async function migrationFiles(): Promise<string[]> {
  return (await readdir(path.join(process.cwd(), "migrations"))).filter((file) => file.endsWith(".sql")).sort();
}

async function apply(db: PGlite, files: string[]): Promise<void> {
  await db.exec("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const done = new Set((await db.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name));
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = await readFile(path.join(process.cwd(), "migrations", file), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query("insert into schema_migrations (name) values ($1)", [file]);
    });
  }
}

test("既存DBで同じ開発者に資格が2件あっても、012以降の移行は成功する", async () => {
  const db = new PGlite();
  try {
    const files = await migrationFiles();
    const before = files.filter((file) => file < "012_qualification_accounts.sql");
    assert.equal(before.includes("011_demo_user_names.sql"), true);
    await apply(db, before);

    await db.exec(`
      insert into users (id, email, name, role, department, manager_id) values
        ('11111111-1111-4111-8111-111111111111', 'tanaka@example.com', 'Misaki Tanaka', 'developer', '開発部', '22222222-2222-4222-8222-222222222222'),
        ('22222222-2222-4222-8222-222222222222', 'suzuki@example.com', 'Sho Suzuki', 'manager', '開発部', null),
        ('33333333-3333-4333-8333-333333333333', 'sato@example.com', 'Ren Sato', 'ospo', 'オープンソース推進室', null),
        ('55555555-5555-4555-8555-555555555555', 'yamada@example.com', 'Ichiro Yamada', 'admin', '情報システム部', null);
      insert into qualifications (id, developer_id, status, manager_id, note, account_usage_confirmed, granted_at, expires_at, created_at)
      values
        ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', '11111111-1111-4111-8111-111111111111', 'qualified', '22222222-2222-4222-8222-222222222222', '最初の資格', true, now() - interval '13 months', now() - interval '1 month', now() - interval '13 months'),
        ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', '11111111-1111-4111-8111-111111111111', 'qualified', '22222222-2222-4222-8222-222222222222', '更新した資格', true, now(), now() + interval '11 months', now());
      insert into events (id, title, url, status, recommended_by, fiscal_year)
      values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', '開発者会議', 'https://example.com/event', 'published', '33333333-3333-4333-8333-333333333333', 2026);
    `);

    const pending = files.filter((file) => file >= "012_qualification_accounts.sql");
    await apply(db, pending);
    await apply(db, pending);

    const applied = (await db.query<{ name: string }>("select name from schema_migrations order by name")).rows.map((row) => row.name);
    assert.equal(applied.includes("012_qualification_accounts.sql"), true);
    assert.equal(applied.includes("013_tanaka_qualification.sql"), true);
    assert.equal(applied.includes("014_qualification_upgrade_repair.sql"), true);
    assert.equal(applied.includes("015_demo_impersonation.sql"), true);
    assert.equal(applied.includes("016_portal_admin_name.sql"), true);
    const sessionColumns = (await db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'sessions'",
    )).rows.map((row) => row.column_name);
    assert.equal(sessionColumns.includes("real_user_id"), true);
    const viewerColumns = (await db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'viewer_actors'",
    )).rows.map((row) => row.column_name);
    assert.equal(viewerColumns.includes("acting_user_id"), true);

    const quals = await db.query<{ n: number }>("select count(*)::int as n from qualifications where developer_id = '11111111-1111-4111-8111-111111111111'");
    assert.equal(quals.rows[0]?.n, 2);

    const accounts = await db.query<{ qualification_id: string; n: number }>(
      `select qualification_id, count(*)::int as n
       from qualification_accounts
       group by qualification_id
       order by qualification_id`,
    );
    assert.equal(accounts.rows.length >= 1, true);
    assert.equal(accounts.rows.every((row) => row.n <= 2), true);

    const latest = await db.query<{ n: number }>(
      `select count(*)::int as n from qualification_accounts
       where qualification_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'`,
    );
    assert.equal(latest.rows[0]?.n, 2);

    const scopes = await db.query<{ scopes: string[] | null }>(
      "select scopes from qualifications where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'",
    );
    assert.equal(Array.isArray(scopes.rows[0]?.scopes), true);

    const events = await db.query<{ status: string }>("select status from events where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'");
    assert.equal(events.rows[0]?.status, "published");
  } finally {
    await db.close();
  }
});

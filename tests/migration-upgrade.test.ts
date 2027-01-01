// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";

async function migrationFiles(): Promise<string[]> {
  return (await readdir(path.join(process.cwd(), "db", "migrations"))).filter((file) => file.endsWith(".sql")).sort();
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

async function apply(db: DatabaseSync, files: string[]): Promise<void> {
  db.exec("create table if not exists schema_migrations (name text primary key, applied_at text not null default (''))");
  const done = new Set((db.prepare("select name from schema_migrations").all() as { name: string }[]).map((row) => row.name));
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = await readFile(path.join(process.cwd(), "db", "migrations", file), "utf8");
    db.exec("begin immediate");
    try {
      for (const statement of splitSql(sql)) {
        const body = statement.replace(/^\s*--.*$/gm, "").trim();
        if (!body) continue;
        const add = /^alter\s+table\s+(\w+)\s+add\s+column\s+(?:if\s+not\s+exists\s+)?(\w+)/i.exec(body);
        if (add) {
          const columns = db.prepare(`pragma table_info(${add[1]})`).all() as { name: string }[];
          if (columns.some((column) => column.name === add[2])) continue;
        }
        db.exec(add ? body.replace(/\bif\s+not\s+exists\b/i, "") : statement);
      }
      db.prepare("insert into schema_migrations (name, applied_at) values (?, ?)").run(file, new Date().toISOString());
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
  }
}

test("既存DBで同じ開発者に資格が2件あっても、012以降の移行は成功する", async () => {
  const db = new DatabaseSync(":memory:");
  db.function("now", () => new Date().toISOString());
  db.function("ago", (spec) => String(spec));
  db.function("ahead", (spec) => String(spec));
  db.exec("pragma foreign_keys = ON");
  try {
    const files = await migrationFiles();
    const before = files.filter((file) => file < "012_qualification_accounts.sql");
    assert.equal(before.includes("011_demo_user_names.sql"), true);
    await apply(db, before);

    db.exec(`
      insert into users (id, email, name, role, department, manager_id) values
        ('11111111-1111-4111-8111-111111111111', 'tanaka@example.com', 'Misaki Tanaka', 'developer', '開発部', '22222222-2222-4222-8222-222222222222'),
        ('22222222-2222-4222-8222-222222222222', 'suzuki@example.com', 'Sho Suzuki', 'manager', '開発部', null),
        ('33333333-3333-4333-8333-333333333333', 'sato@example.com', 'Ren Sato', 'ospo', 'オープンソース推進室', null),
        ('55555555-5555-4555-8555-555555555555', 'yamada@example.com', 'Ichiro Yamada', 'admin', '情報システム部', null);
      insert into qualifications (id, developer_id, status, manager_id, note, account_usage_confirmed, granted_at, expires_at, created_at)
      values
        ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', '11111111-1111-4111-8111-111111111111', 'qualified', '22222222-2222-4222-8222-222222222222', '最初の資格', 1, '2025-11-21T00:00:00.000Z', '2026-11-21T00:00:00.000Z', '2025-11-21T00:00:00.000Z'),
        ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', '11111111-1111-4111-8111-111111111111', 'qualified', '22222222-2222-4222-8222-222222222222', '更新した資格', 1, '2026-12-21T00:00:00.000Z', '2027-11-21T00:00:00.000Z', '2026-12-21T00:00:00.000Z');
      insert into events (id, title, url, status, recommended_by, fiscal_year)
      values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', '開発者会議', 'https://example.com/event', 'published', '33333333-3333-4333-8333-333333333333', 2026);
    `);

    const pending = files.filter((file) => file >= "012_qualification_accounts.sql");
    await apply(db, pending);
    await apply(db, pending);

    const applied = (db.prepare("select name from schema_migrations order by name").all() as { name: string }[]).map((row) => row.name);
    assert.equal(applied.includes("012_qualification_accounts.sql"), true);
    assert.equal(applied.includes("013_tanaka_qualification.sql"), true);
    assert.equal(applied.includes("014_qualification_upgrade_repair.sql"), true);
    assert.equal(applied.includes("015_demo_impersonation.sql"), true);
    assert.equal(applied.includes("016_portal_admin_name.sql"), true);
    assert.equal(applied.includes("017_project_requested_by.sql"), true);
    const projectColumns = (db.prepare("pragma table_info(projects)").all() as { name: string }[]).map((row) => row.name);
    assert.equal(projectColumns.includes("requested_by"), true);
    const sessionColumns = (db.prepare("pragma table_info(sessions)").all() as { name: string }[]).map((row) => row.name);
    assert.equal(sessionColumns.includes("real_user_id"), true);
    const viewerColumns = (db.prepare("pragma table_info(viewer_actors)").all() as { name: string }[]).map((row) => row.name);
    assert.equal(viewerColumns.includes("acting_user_id"), true);

    const quals = db.prepare("select count(*) as n from qualifications where developer_id = '11111111-1111-4111-8111-111111111111'").get() as { n: number };
    assert.equal(quals.n, 2);

    const accounts = db.prepare(
      `select qualification_id, count(*) as n
       from qualification_accounts
       group by qualification_id
       order by qualification_id`,
    ).all() as { qualification_id: string; n: number }[];
    assert.equal(accounts.length >= 1, true);
    assert.equal(accounts.every((row) => row.n <= 2), true);

    const latest = db.prepare(
      `select count(*) as n from qualification_accounts
       where qualification_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'`,
    ).get() as { n: number };
    assert.equal(latest.n, 2);

    const scopes = db.prepare("select scopes from qualifications where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'").get() as { scopes: string };
    assert.equal(Array.isArray(JSON.parse(scopes.scopes)), true);

    const events = db.prepare("select status from events where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'").get() as { status: string };
    assert.equal(events.status, "published");
  } finally {
    db.close();
  }
});

test("017 の既存DBは、複数ロール・ロール行なし・無効な利用者のロールをそのまま引き継ぐ", async () => {
  const db = new DatabaseSync(":memory:");
  db.function("now", () => new Date().toISOString());
  db.function("ago", (spec) => String(spec));
  db.function("ahead", (spec) => String(spec));
  db.exec("pragma foreign_keys = ON");
  try {
    const files = await migrationFiles();
    await apply(db, files.filter((file) => file < "018"));
    db.exec(`
      delete from user_roles;
      delete from users;
      insert into users (id, email, name, role, active) values
        ('multi', 'multi@example.com', '兼任', 'manager', 1),
        ('norow', 'norow@example.com', '行なし', 'ospo', 1),
        ('inactive', 'inactive@example.com', '無効', 'legal', 0),
        ('changed', 'changed@example.com', '変更済み', 'admin', 1);
      insert into user_roles (user_id, role) values
        ('multi', 'manager'), ('multi', 'developer'), ('multi', 'admin'),
        ('inactive', 'legal'),
        ('changed', 'developer');
      insert into notifications (id, role, title, body) values ('old', 'ospo', '旧い通知', '');
    `);
    const pending = files.filter((file) => file >= "018");
    assert.equal(pending.includes("025_capabilities.sql"), true);
    await apply(db, pending);

    const state = () => ({
      assignments: db.prepare("select user_id || ':' || role_id as held from user_role_assignments order by held").all().map((row) => row.held),
      users: db.prepare("select id, role, active from users order by id").all().map((row) => `${row.id}:${row.role}:${row.active}`),
      roles: db.prepare("select id, builtin, customized from roles order by id").all().map((row) => `${row.id}:${row.builtin}:${row.customized}`),
      notices: db.prepare("select role, capability from notifications").all().map((row) => `${row.role}:${row.capability}`),
    });
    const upgraded = state();
    assert.deepEqual(upgraded, {
      assignments: ["changed:developer", "inactive:legal", "multi:admin", "multi:developer", "multi:manager", "norow:ospo"],
      users: ["changed:admin:1", "inactive:legal:0", "multi:manager:1", "norow:ospo:1"],
      roles: ["admin:1:0", "developer:1:0", "legal:1:0", "manager:1:0", "ospo:1:0"],
      notices: ["ospo:null"],
    });
    await apply(db, files);
    assert.deepEqual(state(), upgraded);
  } finally {
    db.close();
  }
});

test("034 は、申請とつながる記録を変えずに種類を増やす", async () => {
  const db = new DatabaseSync(":memory:");
  db.function("now", () => new Date().toISOString());
  db.function("ago", (spec) => String(spec));
  db.function("ahead", (spec) => String(spec));
  db.exec("pragma foreign_keys = ON");
  try {
    const files = await migrationFiles();
    await apply(db, files.filter((file) => file < "034"));
    const insert = (id: string, type: string, renewed: string | null) =>
      db.prepare(
        "insert into applications (id, type, title, applicant_id, manager_id, fiscal_year, status, current_version, lock_version, policy, workflow_snapshot, form_snapshot, renewed_from) values (?, ?, 't', 'u1', 'u1', 2026, 'draft', 1, 1, '{}', '{}', '{}', ?)",
      ).run(id, type, renewed);
    db.exec("insert into users (id, email, name, role) values ('u1', 'a@example.com', 'A', 'developer')");
    insert("a1", "contribution", null);
    insert("a2", "contribution", "a1");
    db.exec("insert into application_versions (id, application_id, version_number, data, created_by, reason) values ('v1', 'a2', 1, '{}', 'u1', 'initial')");
    db.exec("insert into amounts (id, fiscal_year, category, title, amount_jpy, occurred_on, source_kind, source_label, imported_at, created_by) values ('m1', 2026, 'sponsor', '協賛', 5, '2026-05-01', 'manual', '手入力', 'x', 'u1')");
    const state = () => [
      db.prepare("select * from applications order by id").all(),
      db.prepare("select id, category, title, amount_jpy, created_at from amounts").all(),
      db.prepare("select * from application_versions").all(),
      db.prepare("select name from sqlite_master where type = 'index' and tbl_name = 'applications' and name <> 'applications_renewed_idx' order by name").all(),
    ];
    const before = state();
    await apply(db, files.filter((file) => file >= "034"));
    assert.deepEqual(state(), before);
    assert.deepEqual(db.prepare("pragma foreign_key_check").all(), []);
    assert.throws(() => db.exec("delete from applications where id = 'a2'"), /FOREIGN KEY/);
    for (const type of ["project_registration", "blanket_contribution", "community_membership"]) insert(type, type, null);
    assert.throws(() => insert("a4", "unknown", null), /CHECK/);
  } finally {
    db.close();
  }
});

test("028 は、すべての問い合わせに対応できるロールと利用者に、見る権限を同じ期限で引き継ぐ", async () => {
  const db = new DatabaseSync(":memory:");
  db.function("now", () => new Date().toISOString());
  db.function("ago", (spec) => String(spec));
  db.function("ahead", (spec) => String(spec));
  db.exec("pragma foreign_keys = ON");
  try {
    const files = await migrationFiles();
    await apply(db, files.filter((file) => file < "028"));
    db.exec(`
      insert into users (id, email, name, role) values ('u1', 'a@example.com', 'A', 'developer');
      insert into capabilities (id, label_ja, label_en) values ('ticket.manage', 'x', 'x'), ('ticket.create', 'x', 'x');
      insert into roles (id, label_ja, label_en, customized) values ('desk', 'x', 'x', 1);
      update roles set customized = 1 where id = 'ospo';
      insert into role_capabilities (role_id, capability_id) values ('desk', 'ticket.manage'), ('ospo', 'ticket.create');
      insert into user_capabilities (user_id, capability_id, expires_at) values ('u1', 'ticket.manage', '2027-01-01T00:00:00.000Z');
    `);
    await apply(db, files.filter((file) => file >= "028"));
    const roles = db.prepare("select role_id from role_capabilities where capability_id = 'ticket.read.all'").all();
    assert.deepEqual(roles.map((row) => row.role_id), ["desk"]);
    const users = db.prepare("select user_id, expires_at from user_capabilities where capability_id = 'ticket.read.all'").all();
    assert.deepEqual(users.map((row) => [row.user_id, row.expires_at]), [["u1", "2027-01-01T00:00:00.000Z"]]);
  } finally {
    db.close();
  }
});

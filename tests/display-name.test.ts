// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { sql } from "../src/server/db";
import { actAs, actorForViewer, actorFromSession, createSession } from "../src/server/session";
import { DEMO_USERS, ensureAdminRole, sanitizeOwnerDisplayNames } from "../src/server/users";
import { resetDb } from "./helpers";

test("表示名のマフマフは Portal Admin になり、管理者ロールとデモ切替は残る", async () => {
  const previousDemo = process.env.OSPO_DEMO_MODE;
  const previousEmails = process.env.OSPO_ADMIN_EMAILS;
  process.env.OSPO_DEMO_MODE = "true";
  delete process.env.OSPO_ADMIN_EMAILS;
  try {
    await resetDb();
    const id = "66666666-6666-4666-8666-666666666666";
    await sql(
      `insert into users (id, email, name, role, department) values ($1, 'owner@example.com', 'マフマフ', 'admin', '')`,
      [id],
    );
    await sql("insert into user_role_assignments (user_id, role_id) values ($1, 'admin')", [id]);
    const migration = readFileSync("db/migrations/016_portal_admin_name.sql", "utf8");
    await sql(migration);
    await sql(migration);
    const stored = await sql<{ id: string; email: string; name: string; role: string }>(
      "select id, email, name, role from users where id = $1",
      [id],
    );
    assert.equal(stored[0]?.id, id);
    assert.equal(stored[0]?.email, "owner@example.com");
    assert.equal(stored[0]?.name, "Portal Admin");
    assert.equal(stored[0]?.role, "admin");
    const roles = await sql<{ role: string }>("select role_id as role from user_role_assignments where user_id = $1", [id]);
    assert.equal(roles.some((row) => row.role === "admin"), true);

    const signedIn = await actorForViewer({
      sub: "owner-sub",
      stage: "production",
      email: "owner@example.com",
      name: "マフマフ",
    });
    assert.equal(signedIn.id, id);
    assert.equal(signedIn.name, "Portal Admin");
    assert.equal(signedIn.roles.includes("admin"), true);
    assert.equal(signedIn.canSwitchDemo, true);
    await actAs(signedIn, DEMO_USERS.tanaka.id, null);
    const acting = await actorForViewer({
      sub: "owner-sub",
      stage: "production",
      email: "owner@example.com",
      name: "マフマフ",
    });
    assert.equal(acting.id, DEMO_USERS.tanaka.id);
    assert.equal(acting.realUserId, id);
    assert.equal(acting.canSwitchDemo, true);
    await actAs(acting, id, null);
    const back = await actorForViewer({
      sub: "owner-sub",
      stage: "production",
      email: "owner@example.com",
      name: "マフマフ",
    });
    assert.equal(back.id, id);
    assert.equal(back.name, "Portal Admin");
    assert.equal(back.roles.includes("admin"), true);
    const again = await sql<{ name: string }>("select name from users where id = $1", [id]);
    assert.equal(again[0]?.name, "Portal Admin");

    await sql("update users set name = '運用 マフマフ' where id = $1", [id]);
    const repaired = await actorForViewer({
      sub: "owner-sub",
      stage: "production",
      email: "owner@example.com",
      name: "マフマフ",
    });
    assert.equal(repaired.name, "Portal Admin");
    const repairedRow = await sql<{ name: string }>("select name from users where id = $1", [id]);
    assert.equal(repairedRow[0]?.name, "Portal Admin");

    const created = await actorForViewer({
      sub: "new-owner-handle",
      stage: "production",
      email: "handle@example.com",
      name: "マフマフ",
    });
    assert.equal(created.name, "Portal Admin");
    assert.equal(created.roles.includes("admin"), false);
    assert.equal(created.role, "developer");

    await sanitizeOwnerDisplayNames();
    const sessionId = await createSession(DEMO_USERS.yamada.id);
    const admin = await actorFromSession(sessionId);
    assert.equal(admin?.roles.includes("admin"), true);
    await ensureAdminRole(id);
  } finally {
    if (previousDemo === undefined) delete process.env.OSPO_DEMO_MODE;
    else process.env.OSPO_DEMO_MODE = previousDemo;
    if (previousEmails === undefined) delete process.env.OSPO_ADMIN_EMAILS;
    else process.env.OSPO_ADMIN_EMAILS = previousEmails;
    await resetDb();
  }
});

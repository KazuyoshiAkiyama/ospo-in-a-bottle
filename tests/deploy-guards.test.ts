// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { loadSettingsFile, resolveDemoMode } from "../src/server/config";
import { demoSeedEnabledFor, seedDemoIfEmpty } from "../src/server/demo-seed";
import { sql } from "../src/server/db";
import { getSettings } from "../src/server/settings";
import { cookieSecureFromEnv } from "../src/server/session";
import { renameDemoUsers } from "../src/server/users";
import { resetDb } from "./helpers";

test("https の公開 URL では Cookie が Secure になり、OIDC ではデモデータを入れない", () => {
  assert.equal(cookieSecureFromEnv({}), false);
  assert.equal(cookieSecureFromEnv({ COOKIE_SECURE: "true" }), true);
  assert.equal(cookieSecureFromEnv({ APP_BASE_URL: "https://ospo.example.com", COOKIE_SECURE: "false" }), true);
  assert.equal(cookieSecureFromEnv({ APP_BASE_URL: "http://127.0.0.1:3000" }), false);
  assert.equal(demoSeedEnabledFor(undefined, "dev"), false);
  assert.equal(demoSeedEnabledFor("false", "dev"), false);
  assert.equal(demoSeedEnabledFor("true", "dev"), true);
  assert.equal(demoSeedEnabledFor(undefined, "oidc"), false);
  assert.equal(demoSeedEnabledFor("true", "oidc"), false);
});

test("出荷時のデモモードはオフで、明示したときだけオンになる", () => {
  const previous = process.env.OSPO_DEMO_MODE;
  delete process.env.OSPO_DEMO_MODE;
  try {
    assert.equal(loadSettingsFile().demoMode, false);
    assert.equal(resolveDemoMode(false), false);
    process.env.OSPO_DEMO_MODE = "true";
    assert.equal(resolveDemoMode(false), true);
    assert.equal(loadSettingsFile().demoMode, true);
  } finally {
    if (previous === undefined) delete process.env.OSPO_DEMO_MODE;
    else process.env.OSPO_DEMO_MODE = previous;
  }
});

test("compose はデータベースのパスワードをファイルに書かない", () => {
  const compose = readFileSync("docker-compose.yml", "utf8");
  assert.equal(compose.includes("POSTGRES_PASSWORD"), false);
  assert.equal(compose.includes("postgres://"), false);
  assert.match(compose, /OSPO_DB_PATH/);
  assert.match(compose, /\/data\/ospo\.sqlite/);
});

test("compose は .env.example の変数をすべてコンテナーに渡す", () => {
  const compose = readFileSync("docker-compose.yml", "utf8");
  const names = [...readFileSync(".env.example", "utf8").matchAll(/^([A-Z_]+)=/gm)].map((match) => match[1]);
  for (const name of ["OSPO_BOOTSTRAP_ADMIN_EMAIL", "OSPO_BOOTSTRAP_ADMIN_NAME", "OIDC_CLIENT_SECRET", "OSPO_MCP_ALLOWED_ORIGINS"]) {
    assert.equal(names.includes(name), true, name);
  }
  assert.deepEqual(names.filter((name) => !compose.includes(`\${${name}:-`)), []);
  const read = ["src/server/mcp/http.ts", "src/server/mcp/rate-limit.ts"].flatMap((file) => readFileSync(file, "utf8").match(/OSPO_MCP_[A-Z_]+/g) ?? []);
  assert.deepEqual(read.filter((name) => !names.includes(name)), []);
});

test("本番の環境変数ではデモデータを入れず、デモモードを切る", async () => {
  const previous = {
    demo: process.env.OSPO_DEMO_MODE,
    seed: process.env.OSPO_SEED_DEMO,
    email: process.env.OSPO_BOOTSTRAP_ADMIN_EMAIL,
    name: process.env.OSPO_BOOTSTRAP_ADMIN_NAME,
  };
  process.env.OSPO_DEMO_MODE = "false";
  process.env.OSPO_SEED_DEMO = "false";
  process.env.OSPO_BOOTSTRAP_ADMIN_EMAIL = "admin@example.com";
  process.env.OSPO_BOOTSTRAP_ADMIN_NAME = "本番管理者";
  try {
    assert.equal(resolveDemoMode(true), false);
    await resetDb();
    await resetDb();
    await sql("pragma foreign_keys = OFF");
    await sql("delete from user_roles");
    await sql("delete from user_role_assignments");
    await sql("delete from users");
    await sql("pragma foreign_keys = ON");
    await seedDemoIfEmpty();
    const users = await sql<{ email: string; role: string }>("select email, role from users order by email");
    assert.deepEqual(users, [{ email: "admin@example.com", role: "admin" }]);
    const roles = await sql<{ role: string }>("select role from user_roles");
    assert.deepEqual(roles, [{ role: "admin" }]);
    assert.deepEqual(await sql("select role_id from user_role_assignments"), [{ role_id: "admin" }]);
    const apps = await sql<{ n: number }>("select count(*)::int as n from applications");
    assert.equal(Number(apps[0]?.n), 0);
    assert.equal((await getSettings()).demoMode, false);
    const before = await sql<{ n: number }>("select count(*)::int as n from users");
    await seedDemoIfEmpty();
    const after = await sql<{ n: number }>("select count(*)::int as n from users");
    assert.equal(Number(after[0]?.n), Number(before[0]?.n));
  } finally {
    if (previous.demo === undefined) delete process.env.OSPO_DEMO_MODE;
    else process.env.OSPO_DEMO_MODE = previous.demo;
    if (previous.seed === undefined) delete process.env.OSPO_SEED_DEMO;
    else process.env.OSPO_SEED_DEMO = previous.seed;
    if (previous.email === undefined) delete process.env.OSPO_BOOTSTRAP_ADMIN_EMAIL;
    else process.env.OSPO_BOOTSTRAP_ADMIN_EMAIL = previous.email;
    if (previous.name === undefined) delete process.env.OSPO_BOOTSTRAP_ADMIN_NAME;
    else process.env.OSPO_BOOTSTRAP_ADMIN_NAME = previous.name;
    await resetDb();
  }
});

test("デモの投入は OSPO_SEED_DEMO=true のときだけ行い、既存の利用者は残す", async () => {
  const previous = {
    seed: process.env.OSPO_SEED_DEMO,
    email: process.env.OSPO_BOOTSTRAP_ADMIN_EMAIL,
  };
  delete process.env.OSPO_SEED_DEMO;
  delete process.env.OSPO_BOOTSTRAP_ADMIN_EMAIL;
  try {
    await resetDb();
    await sql("pragma foreign_keys = OFF");
    await sql("delete from user_roles");
    await sql("delete from user_role_assignments");
    await sql("delete from users");
    await sql("pragma foreign_keys = ON");
    await seedDemoIfEmpty();
    const empty = await sql<{ n: number }>("select count(*)::int as n from users");
    assert.equal(Number(empty[0]?.n), 0);

    process.env.OSPO_SEED_DEMO = "true";
    await seedDemoIfEmpty();
    const seeded = await sql<{ n: number }>("select count(*)::int as n from users");
    assert.equal(Number(seeded[0]?.n), 5);

    await sql("update users set name = '残す' where email = 'tanaka@example.com'");
    await seedDemoIfEmpty();
    const kept = await sql<{ name: string }>("select name from users where email = 'tanaka@example.com'");
    assert.equal(kept[0]?.name, "残す");
  } finally {
    if (previous.seed === undefined) delete process.env.OSPO_SEED_DEMO;
    else process.env.OSPO_SEED_DEMO = previous.seed;
    if (previous.email === undefined) delete process.env.OSPO_BOOTSTRAP_ADMIN_EMAIL;
    else process.env.OSPO_BOOTSTRAP_ADMIN_EMAIL = previous.email;
    await resetDb();
  }
});

test("既存のデモ利用者名は、データを消さずにローマ字へ直す", async () => {
  await resetDb();
  await sql("update users set name = '田中 美咲' where email = 'tanaka@example.com'");
  await sql("update users set name = '鈴木 翔' where email = 'suzuki@example.com'");
  await sql("update users set name = '佐藤 蓮' where email = 'sato@example.com'");
  await sql("update users set name = '高橋 葵' where email = 'takahashi@example.com'");
  await sql("update users set name = '山田 一郎' where email = 'yamada@example.com'");
  const before = await sql<{ n: number }>("select count(*)::int as n from applications");
  await renameDemoUsers();
  const names = await sql<{ email: string; name: string }>(
    "select email, name from users where email like '%@example.com' order by email",
  );
  assert.deepEqual(names, [
    { email: "sato@example.com", name: "Ren Sato" },
    { email: "suzuki@example.com", name: "Sho Suzuki" },
    { email: "takahashi@example.com", name: "Aoi Takahashi" },
    { email: "tanaka@example.com", name: "Misaki Tanaka" },
    { email: "yamada@example.com", name: "Ichiro Yamada" },
  ]);
  const after = await sql<{ n: number }>("select count(*)::int as n from applications");
  assert.equal(Number(after[0]?.n), Number(before[0]?.n));
  await renameDemoUsers();
  const again = await sql<{ name: string }>("select name from users where email = 'tanaka@example.com'");
  assert.equal(again[0]?.name, "Misaki Tanaka");
});

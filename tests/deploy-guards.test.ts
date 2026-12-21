import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveDemoMode } from "../src/server/config";
import { demoSeedEnabledFor, seedDemoIfEmpty } from "../src/server/demo-seed";
import { sql } from "../src/server/db";
import { getSettings } from "../src/server/settings";
import { authModeFrom, cookieSecureFromEnv } from "../src/server/session";
import { resetDb } from "./helpers";

test("https の公開 URL では Cookie が Secure になり、OIDC は開発ログインに戻らない", () => {
  assert.equal(cookieSecureFromEnv({}), false);
  assert.equal(cookieSecureFromEnv({ COOKIE_SECURE: "true" }), true);
  assert.equal(cookieSecureFromEnv({ APP_BASE_URL: "https://ospo.example.com", COOKIE_SECURE: "false" }), true);
  assert.equal(cookieSecureFromEnv({ APP_BASE_URL: "http://127.0.0.1:3000" }), false);
  assert.equal(authModeFrom({ provider: "oidc" }), "oidc");
  assert.equal(authModeFrom({ provider: "dev" }), "dev");
  assert.equal(authModeFrom({ cursorAppId: "app", provider: "oidc" }), "cursor");
  assert.equal(demoSeedEnabledFor(undefined, "dev"), true);
  assert.equal(demoSeedEnabledFor("false", "dev"), false);
  assert.equal(demoSeedEnabledFor(undefined, "oidc"), false);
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
    await sql(`
      truncate table
        project_insight_snapshots,
        project_insight_failures,
        project_insight_usage,
        archive_objects,
        jobs,
        notifications,
        audit_events,
        contribution_notifications,
        tickets,
        qualifications,
        projects,
        domain_events,
        training_records,
        application_versions,
        applications,
        events,
        amounts,
        amount_imports,
        viewer_actors,
        sessions,
        oidc_states,
        user_roles,
        users
      restart identity cascade
    `);
    await seedDemoIfEmpty();
    const users = await sql<{ email: string; role: string }>("select email, role from users order by email");
    assert.deepEqual(users, [{ email: "admin@example.com", role: "admin" }]);
    const roles = await sql<{ role: string }>("select role from user_roles");
    assert.deepEqual(roles, [{ role: "admin" }]);
    const apps = await sql<{ n: number }>("select count(*)::int as n from applications");
    assert.equal(Number(apps[0]?.n), 0);
    assert.equal((await getSettings()).demoMode, false);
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

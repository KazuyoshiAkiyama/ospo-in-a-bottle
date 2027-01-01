// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync as mkdirSyncFs, writeFileSync } from "node:fs";
import { once } from "node:events";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { moduleRoutes } from "../modules/routes";
import { hashPassword } from "../src/server/passwords";
import { test } from "node:test";
import { mkdtempSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

type Jar = Map<string, string>;

function cookieHeader(jar: Jar): string {
  return [...jar.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
}

function remember(jar: Jar, response: Response): void {
  const raw = response.headers.getSetCookie?.() ?? [];
  for (const item of raw) {
    const pair = item.split(";")[0] ?? "";
    const eq = pair.indexOf("=");
    if (eq > 0) jar.set(pair.slice(0, eq), pair.slice(eq + 1));
  }
}

async function assertNoServerError(response: Response, label: string): Promise<string> {
  const body = await response.clone().text();
  assert.equal(response.status >= 500, false, `${label} -> ${response.status} ${body.slice(0, 180)}`);
  assert.equal(body.includes("Internal Server Error"), false, label);
  return body;
}

async function freePort(): Promise<number> {
  const server = createServer().listen(0);
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  server.close();
  return port;
}

async function prepareDatabase(name: string): Promise<string> {
  const dir = mkdtempSync(path.join(tmpdir(), `ospo-${name}-`));
  const file = path.join(dir, "ospo.sqlite");
  return file;
}

function prepareStandalone(): string {
  const root = path.join(process.cwd(), ".next", "standalone");
  mkdirSyncFs(path.join(root, ".next"), { recursive: true });
  cpSync(path.join(process.cwd(), ".next", "static"), path.join(root, ".next", "static"), { recursive: true });
  cpSync(path.join(process.cwd(), "public"), path.join(root, "public"), { recursive: true });
  cpSync(path.join(process.cwd(), "db"), path.join(root, "db"), { recursive: true });
  cpSync(path.join(process.cwd(), "config"), path.join(root, "config"), { recursive: true });
  cpSync(path.join(process.cwd(), "samples"), path.join(root, "samples"), { recursive: true });
  return path.join(root, "server.js");
}

function startServer(port: number, databasePath: string, demoMode: boolean): { child: ChildProcess; log: () => string } {
  const server = prepareStandalone();
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    OSPO_DEMO_MODE: demoMode ? "true" : "false",
    OSPO_SEED_DEMO: "true",
    OSPO_DB_PATH: databasePath,
  };
  delete env.OSPO_DB;
  delete env.DATABASE_URL;
  const child = spawn(process.execPath, [server], {
    cwd: path.join(process.cwd(), ".next", "standalone"),
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout?.on("data", (chunk) => {
    log += String(chunk);
  });
  child.stderr?.on("data", (chunk) => {
    log += String(chunk);
  });
  return { child, log: () => log };
}

async function waitForServer(child: ChildProcess, base: string): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < 30_000) {
    if (child.exitCode !== null) throw new Error(`next start exited ${child.exitCode}`);
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.status < 500) return;
    } catch {
      // The server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("production server did not start");
}

async function hit(base: string, jar: Jar, pathName: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("cookie", cookieHeader(jar));
  if (init.method && init.method !== "GET") {
    headers.set("sec-fetch-site", "same-origin");
    headers.set("origin", base);
  }
  const response = await fetch(`${base}${pathName}`, { ...init, headers, redirect: "manual" });
  remember(jar, response);
  return response;
}

function firstHref(html: string, prefix: string): string | null {
  const match = html.match(new RegExp(`href="${prefix}/([^"?#]+)"`));
  return match?.[1] ? `${prefix}/${match[1]}` : null;
}

// app/loading.tsx makes Next.js answer 200 and redirect inside the stream.
const TO_LOGIN = /NEXT_REDIRECT;replace;\/login;/;

const PAGES = [
  "/",
  "/login",
  "/applications",
  "/applications/new",
  "/applications/new?type=contribution",
  "/applications/new?type=publication",
  "/applications/new?type=project_registration",
  "/applications/new?type=blanket_contribution",
  "/applications/new?type=community_membership",
  "/applications/new?type=sponsorship",
  "/applications?status=notice",
  "/projects",
  "/qualifications",
  "/contribution-notes",
  "/tickets",
  "/guide",
  "/guide/policy",
  "/events",
  "/blog",
  "/blog/new",
  "/library",
  "/library/new",
  "/community",
  "/amounts",
  "/amounts/new",
  "/amounts/import",
  "/settings",
  "/training",
  "/account",
  "/licenses",
];

test("本番ビルドの主要画面と操作は日本語でも英語でも 500 を返さない", { timeout: 180_000 }, async (t) => {
  if (!existsSync(".next/BUILD_ID")) {
    assert.equal(process.env.CI, undefined, "CI ではビルドの後に実行します");
    t.skip("先に npm run build が必要です");
    return;
  }
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const databaseUrl = await prepareDatabase("sweep_on");
  const { child, log } = startServer(port, databaseUrl, true);
  try {
    await waitForServer(child, base);
    const jar: Jar = new Map();
    const loginPage = await hit(base, jar, "/login");
    const loginHtml = await assertNoServerError(loginPage, "GET /login");
    assert.equal(loginHtml.includes("田中 美咲"), false);
    const publicLicenses = await hit(base, jar, "/licenses");
    const publicLicenseHtml = await assertNoServerError(publicLicenses, "GET /licenses before login");
    assert.equal(publicLicenses.status, 200);
    assert.equal(publicLicenseHtml.includes("Copyright 2026 Kazuyoshi Akiyama"), true);
    assert.equal(publicLicenseHtml.includes("/login"), true);

    const login = await hit(base, jar, "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: "55555555-5555-4555-8555-555555555555" }),
    });
    await assertNoServerError(login, "POST /api/auth/login");
    assert.equal(login.status, 200);

    for (const lang of ["ja", "en"] as const) {
      jar.set("ospo_lang", lang);
      for (const pathName of PAGES) {
        const response = await hit(base, jar, pathName);
        const body = await assertNoServerError(response, `${lang} GET ${pathName}`);
        assert.equal(response.status, 200, `${lang} GET ${pathName} -> ${response.status}`);
        if (pathName === "/") assert.equal(body.includes("田中 美咲"), false);
      }
    }

    const applications = await hit(base, jar, "/applications");
    const applicationHtml = await assertNoServerError(applications, "GET /applications for detail");
    const applicationPath = firstHref(applicationHtml, "/applications");
    if (applicationPath && applicationPath !== "/applications/new") {
      await assertNoServerError(await hit(base, jar, applicationPath), "GET application detail");
    }
    await assertNoServerError(await hit(base, jar, "/applications/not-a-real-id"), "GET missing application");

    const projects = await hit(base, jar, "/api/projects");
    await assertNoServerError(projects, "GET /api/projects");
    const projectRows = (await projects.json()) as { id: string }[];
    if (projectRows[0]) {
      await assertNoServerError(await hit(base, jar, `/projects/${projectRows[0].id}`), "GET project detail");
      const refresh = await hit(base, jar, `/api/projects/${projectRows[0].id}/insight`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      await assertNoServerError(refresh, "POST insight refresh");
    }
    await assertNoServerError(await hit(base, jar, "/projects/not-a-real-id"), "GET missing project");

    const qualifications = await hit(base, jar, "/api/qualifications");
    await assertNoServerError(qualifications, "GET /api/qualifications");
    const qualificationRows = (await qualifications.json()) as { id: string }[];
    if (qualificationRows[0]) {
      await assertNoServerError(await hit(base, jar, `/qualifications/${qualificationRows[0].id}`), "GET qualification detail");
    }

    const tickets = await hit(base, jar, "/api/tickets");
    await assertNoServerError(tickets, "GET /api/tickets");
    const ticketRows = (await tickets.json()) as { id: string }[];
    if (ticketRows[0]) {
      await assertNoServerError(await hit(base, jar, `/tickets/${ticketRows[0].id}`), "GET ticket detail");
    }

    const send = (pathName: string, body: unknown) =>
      hit(base, jar, pathName, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const created = await send("/api/articles", { kind: "blog", title: "Sweep", slug: "sweep", language: "en", bodyMd: "x" });
    const { article } = (await created.json()) as { article: { id: string; version: number } };
    const articleApi = `/api/articles/${article.id}`;
    assert.equal((await send(articleApi, { action: "publish" })).status, 409);
    assert.equal((await send(articleApi, { action: "publish", version: article.version })).status, 200);

    const eventsPage = await hit(base, jar, "/events");
    const eventsHtml = await assertNoServerError(eventsPage, "GET /events for detail");
    const eventPath = firstHref(eventsHtml, "/events");
    if (eventPath) await assertNoServerError(await hit(base, jar, eventPath), "GET event detail");
    await assertNoServerError(await hit(base, jar, "/events/not-a-real-id"), "GET missing event");

    const exported = await hit(base, jar, "/api/applications/export?format=json");
    await assertNoServerError(exported, "GET export json");
    const archive = await hit(base, jar, "/api/archives", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fiscalYear: 2026 }),
    });
    await assertNoServerError(archive, "POST archive");

    const adminHome = await hit(base, jar, "/");
    const adminHtml = await assertNoServerError(adminHome, "GET admin home");
    assert.equal(adminHtml.includes('aria-label="ロール"') || adminHtml.includes('aria-label="Role"'), true);

    const switched = await hit(base, jar, "/api/auth/act-as", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: "11111111-1111-4111-8111-111111111111" }),
    });
    await assertNoServerError(switched, "POST act-as demo on");
    assert.equal(switched.status, 200);
    const home = await hit(base, jar, "/");
    const homeBody = await assertNoServerError(home, "GET home after role switch");
    assert.equal(homeBody.includes("What would you like to do?") || homeBody.includes("何をしたいですか？"), true);
    assert.equal(homeBody.includes('href="/settings"'), false);
    assert.equal(homeBody.includes('aria-label="ロール"') || homeBody.includes('aria-label="Role"'), true);
    const back = await hit(base, jar, "/api/auth/act-as", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: "55555555-5555-4555-8555-555555555555" }),
    });
    await assertNoServerError(back, "POST act-as back to admin");
    assert.equal(back.status, 200);

    const roles = [
      ["developer", "11111111-1111-4111-8111-111111111111"],
      ["manager", "22222222-2222-4222-8222-222222222222"],
      ["ospo", "33333333-3333-4333-8333-333333333333"],
      ["legal", "44444444-4444-4444-8444-444444444444"],
      ["admin", "55555555-5555-4555-8555-555555555555"],
    ] as const;
    for (const [role, userId] of roles) {
      const roleJar: Jar = new Map();
      const roleLogin = await hit(base, roleJar, "/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      await assertNoServerError(roleLogin, `${role} login`);
      assert.equal(roleLogin.status, 200);
      for (const lang of ["ja", "en"] as const) {
        roleJar.set("ospo_lang", lang);
        for (const pathName of ["/", "/training", "/qualifications", "/events", "/amounts", "/projects", "/tickets", "/settings", "/account", "/licenses"]) {
          const response = await hit(base, roleJar, pathName);
          await assertNoServerError(response, `${lang} ${role} ${pathName}`);
          if (pathName !== "/settings" || role === "admin") {
            assert.equal(response.status, 200, `${lang} ${role} ${pathName} -> ${response.status}`);
          }
          if (pathName === "/settings" && role !== "admin") {
            const settingsBody = await response.clone().text();
            assert.equal(settingsBody.includes("config/auth.yaml"), false, `${role} settings leak`);
            assert.equal(
              settingsBody.includes("設定を見る権限がありません") || settingsBody.includes("You cannot view settings"),
              true,
              `${lang} ${role} settings denial`,
            );
          }
        }
      }
    }

    const applicant: Jar = new Map();
    const applicantLogin = await hit(base, applicant, "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: "11111111-1111-4111-8111-111111111111" }),
    });
    await assertNoServerError(applicantLogin, "applicant login");
    assert.equal(applicantLogin.status, 200);
    const applicantHome = await hit(base, applicant, "/");
    const applicantHtml = await assertNoServerError(applicantHome, "GET applicant home");
    assert.equal(applicantHtml.includes('aria-label="ロール"') || applicantHtml.includes('aria-label="Role"'), false);
    assert.equal(applicantHtml.includes('href="/projects"'), true);
    assert.equal(applicantHtml.includes('href="/qualifications"'), false);
    assert.equal(applicantHtml.includes('href="/training"'), true);
    assert.equal(applicantHtml.includes('href="/amounts"'), false);
    assert.equal(applicantHtml.includes('href="/settings"'), false);
    const deniedUsers = await hit(base, applicant, "/api/users");
    await assertNoServerError(deniedUsers, "applicant users");
    assert.equal(deniedUsers.status, 403);
    const deniedSmtp = await hit(base, applicant, "/api/settings/smtp-test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: "ops@example.com" }),
    });
    await assertNoServerError(deniedSmtp, "applicant smtp test");
    assert.equal(deniedSmtp.status, 403);
    const tanakaId = "11111111-1111-4111-8111-111111111111";
    const roleBody = JSON.stringify({ label: { ja: "監査", en: "Auditor" }, capabilities: ["export.run"] });
    for (const [method, pathName, body] of [
      ["POST", "/api/roles", roleBody],
      ["PUT", "/api/roles/legal", roleBody],
      ["DELETE", "/api/roles/legal", undefined],
      ["POST", "/api/roles/legal/reset", undefined],
      ["GET", "/api/users/55555555-5555-4555-8555-555555555555/capabilities", undefined],
      ["PUT", `/api/users/${tanakaId}/capabilities`, JSON.stringify({ grants: [] })],
    ] as const) {
      const init = { method, headers: { "content-type": "application/json" }, body };
      const anonymous = await hit(base, new Map(), pathName, init);
      assert.equal(anonymous.status, 401, `signed out ${method} ${pathName}`);
      const refused = await hit(base, applicant, pathName, init);
      assert.equal(refused.status, 403, `applicant ${method} ${pathName}`);
    }
    const own = await hit(base, applicant, `/api/users/${tanakaId}/capabilities`);
    assert.equal(own.status, 200);
    const createdRole = await hit(base, jar, "/api/roles", { method: "POST", headers: { "content-type": "application/json" }, body: roleBody });
    assert.equal(createdRole.status, 200);
    const { id: roleId } = (await createdRole.json()) as { id: string };
    const deletedRole = await hit(base, jar, `/api/roles/${roleId}`, { method: "DELETE" });
    assert.equal(deletedRole.status, 200);
    const badGrant = await hit(base, jar, `/api/users/${tanakaId}/capabilities`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ grants: [{ capability: "unknown" }] }),
    });
    assert.equal(badGrant.status, 400);
    for (const { pages, api, publicPages, publicApi } of Object.values(moduleRoutes)) {
      const real = (route: string) => base + route.replace(/:\w+/g, "x");
      for (const route of Object.keys(pages)) {
        assert.match(await (await fetch(real(route))).text(), TO_LOGIN, `signed out ${route}`);
      }
      for (const [route, handlers] of Object.entries(api)) {
        for (const method of ["GET", "POST", "PATCH", "DELETE"].filter((name) => name in handlers)) {
          assert.equal((await hit(base, new Map(), real(route).slice(base.length), { method })).status, 401, `signed out ${method} ${route}`);
          if (method === "GET") continue;
          const headers = { cookie: `ospo_session=${applicant.get("ospo_session")}`, origin: "https://other.example.com", "sec-fetch-site": "cross-site" };
          assert.equal((await fetch(real(route), { method, headers })).status, 403, `other site ${method} ${route}`);
        }
      }
      for (const route of [...Object.keys(publicPages ?? {}), ...Object.keys(publicApi ?? {})]) {
        assert.doesNotMatch(await (await fetch(real(route))).text(), TO_LOGIN, `public ${route}`);
      }
    }

    const signedLicenses = await hit(base, applicant, "/licenses");
    const signedLicenseHtml = await assertNoServerError(signedLicenses, "GET /licenses after login");
    assert.equal(signedLicenses.status, 200);
    assert.equal(signedLicenseHtml.includes("Apache License 2.0") || signedLicenseHtml.includes("Apache License 2.0"), true);
    for (const userId of ["55555555-5555-4555-8555-555555555555", "22222222-2222-4222-8222-222222222222"]) {
      const denied = await hit(base, applicant, "/api/auth/act-as", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      await assertNoServerError(denied, "applicant act-as");
      assert.equal(denied.status, 403);
    }
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : error}\n${log().slice(-1500)}`);
  } finally {
    child.kill("SIGKILL");
  }
});

test("CFP とブログだけを切ると、イベントとアカウントの画面は、その操作だけを出さない", { timeout: 120_000 }, async (t) => {
  if (!existsSync(".next/BUILD_ID")) {
    assert.equal(process.env.CI, undefined, "CI ではビルドの後に実行します");
    t.skip("先に npm run build が必要です");
    return;
  }
  const texts = async (modules: string) => {
    const org = mkdtempSync(path.join(tmpdir(), "ospo-org-"));
    mkdirSyncFs(path.join(org, "config"));
    writeFileSync(path.join(org, "config", "plugins.yaml"), modules);
    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    const database = await prepareDatabase("switches");
    process.env.OSPO_ORG_DIR = org;
    const { child, log } = startServer(port, database, true);
    delete process.env.OSPO_ORG_DIR;
    try {
      await waitForServer(child, base);
      const jar: Jar = new Map();
      const login = await hit(base, jar, "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "tanaka@example.com", password: "demo" }) });
      assert.equal(login.status, 200, log());
      const events = await (await hit(base, jar, "/events")).text();
      const event = firstHref(events, "/events");
      assert.ok(event, "the list links to an event");
      const pages = [events, await (await hit(base, jar, event)).text(), await (await hit(base, jar, "/account")).text()];
      assert.equal(pages.some((html) => html.includes("NEXT_HTTP_ERROR_FALLBACK")), false);
      return [/自分のCFP下書き/, /class="ev-action"[^>]*>(?:(?!<\/button>).)*CFP/, /ブログの新着をメールで受け取る/].map((shown, index) => shown.test(pages[index]!));
    } finally {
      child.kill("SIGTERM");
    }
  };
  assert.deepEqual(await Promise.all([texts("modules: {}\n"), texts("modules: { cfp: false, blog: false }\n")]), [[true, true, true], [false, false, false]]);
});

test("全ロールが同じ画面を使い、権限があるときだけ要素が足され、権限のない操作は拒否される", { timeout: 120_000 }, async (t) => {
  if (!existsSync(".next/BUILD_ID")) {
    assert.equal(process.env.CI, undefined, "CI ではビルドの後に実行します");
    t.skip("先に npm run build が必要です");
    return;
  }
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const databasePath = await prepareDatabase("roles");
  const { child, log } = startServer(port, databasePath, true);
  const common: Record<string, string[]> = { qualifications: [], home: ["何をしたいですか？", "今すぐ対応が必要", "お知らせ"], training: ["<h1>研修</h1>", "受講の履歴"], list: ["<h1>申請一覧</h1>"], request: ["承認の要否", "参加申請", "スポンサー・展示"], account: ["申請するとすぐに成立することがあります"] };
  const added = {
    account: [],
    request: [],
    home: ["あなたの確認・承認待ち", "未対応の相談", "プロジェクトの注意"],
    training: ["研修の管理", "全員の受講状況"],
    list: ['href="/applications?queue=review"'],
    qualifications: ["同意・付与待ち", "全員の資格"],
  };
  const post = (jar: Jar, url: string, body: unknown) =>
    hit(base, jar, url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  try {
    await waitForServer(child, base);
    const db = new DatabaseSync(databasePath);
    db.function("now", () => new Date().toISOString());
    const idOf = (user: string) => (db.prepare("select id from users where email = ?").get(`${user}@example.com`) as { id: string }).id;
    const qualify = db.prepare("insert into qualifications (id, developer_id, status, manager_id, expires_at) values (?, ?, ?, ?, ?)");
    qualify.run("q-valid", idOf("tanaka"), "qualified", idOf("suzuki"), "2099-01-01");
    qualify.run("q-consent", idOf("yamada"), "manager_consent", idOf("suzuki"), null);
    qualify.run("q-grant", idOf("takahashi"), "ospo_review", idOf("suzuki"), null);
    db.prepare("insert into training_records (id, user_id, course_id, completed_on, expires_on, recorded_by, note) values ('t-other', ?, 'TANAKA-ONLY', '2026-04-01', '2099-01-01', ?, '')").run(idOf("tanaka"), idOf("sato"));
    const event = db.prepare("select id, fiscal_year from events limit 1").get() as { id: string; fiscal_year: number };
    const waiting = db.prepare("select id, lock_version from applications where status = 'ospo_review'").get() as { id: string; lock_version: number };
    db.close();
    const see = async (user: string, lockVersion = waiting.lock_version) => {
      const jar: Jar = new Map([["ospo_lang", "ja"]]);
      assert.equal((await post(jar, "/api/auth/login", { email: `${user}@example.com`, password: "demo" })).status, 200, log());
      const shown: Record<string, string[]> = {};
      for (const [name, url] of [["home", "/"], ["training", "/training"], ["list", "/applications"], ["account", "/account"], ["request", "/applications/new"], ["qualifications", "/qualifications"]] as const) {
        const response = await hit(base, jar, url);
        const html = (await response.text()).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<!-- -->/g, "");
        const main = html.slice(html.indexOf("<main")).replace(/<nav class="tabbar"[\s\S]*?<\/nav>/g, "");
        if (response.status === 200) assert.equal(html.includes("として表示しています"), user === "yamada", `${user} ${url}`);
        if (name === "training") assert.equal(main.includes("TANAKA-ONLY"), user === "tanaka", user);
        if (name === "home" && ["tanaka", "suzuki"].includes(user)) assert.ok(html.includes('aria-label="貢献者資格あり"'), user);
        if (name === "home") assert.equal(main.includes("同意・付与待ち"), ["suzuki", "sato", "yamada"].includes(user), user);
        if (response.status === 307) {
          shown[name] = [];
          continue;
        }
        for (const text of common[name]) assert.ok(main.includes(text), `${user} ${url} ${text}`);
        shown[name] = added[name].filter((text: string) => main.includes(text));
      }
      const approve = await post(jar, `/api/applications/${waiting.id}/transition`, { action: "approve", lockVersion });
      const record = await post(jar, "/api/training", { userIds: [], completedOn: "2026-04-01" });
      const direct = await post(jar, "/api/projects", { name: "direct", repoUrl: `https://github.com/direct/${user}` });
      assert.equal(direct.status, ["sato", "yamada"].includes(user) ? 200 : 403, `${user} POST /api/projects`);
      return { ...shown, approve: approve.status, record: record.status };
    };
    const jar: Jar = new Map();
    await post(jar, "/api/auth/login", { email: "takahashi@example.com", password: "demo" });
    const attend = (submit: boolean) => post(jar, "/api/applications", { type: "event_attendance", fiscalYear: event.fiscal_year, eventId: event.id, submit, data: {} });
    assert.deepEqual([(await attend(false)).status, (await attend(true)).status], [200, 409]);
    assert.equal((await post(jar, "/api/applications/preview", { type: ["contribution"], data: {} })).status, 400);
    const { account: [], request: [], home, training, list, qualifications } = added;
    assert.deepEqual(await see("tanaka"), { account: [], request: [], home: [], training: [], list: [], qualifications: [], approve: 403, record: 403 });
    assert.deepEqual(await see("suzuki"), { account: [], request: [], home: [home[0]], training: [], list, qualifications: [], approve: 403, record: 403 });
    assert.deepEqual(await see("takahashi"), { account: [], request: [], home: [home[0]], training: [], list, qualifications: [], approve: 403, record: 403 });
    assert.deepEqual(await see("sato", -1), { account: [], request: [], home, training, list, qualifications, approve: 409, record: 400 });
    assert.deepEqual(await see("yamada", -1), { account: [], request: [], home, training, list, qualifications, approve: 409, record: 400 });
  } finally {
    child.kill("SIGTERM");
  }
});

test("大きなファイルが壊れずに登録され、受講者が途中から読める", { timeout: 120_000 }, async (t) => {
  if (!existsSync(".next/BUILD_ID")) {
    t.skip("先に npm run build が必要です");
    return;
  }
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const { child, log } = startServer(port, await prepareDatabase("upload"), true);
  try {
    await waitForServer(child, base);
    const login = async (user: string) => {
      const jar: Jar = new Map();
      assert.equal((await hit(base, jar, "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: `${user}@example.com`, password: "demo" }) })).status, 200, log());
      return jar;
    };
    const [ospo, applicant] = [await login("sato"), await login("tanaka")];
    const send = async (jar: Jar, method: string, url: string, body: unknown) => hit(base, jar, url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const bytes = randomBytes(20 * 1024 * 1024 + 123);
    bytes.write("ftyp", 4, "latin1");
    const start = { name: "動画.mp4", size: bytes.length };
    assert.equal((await send(new Map(), "POST", "/api/training/upload", start)).status, 401);
    assert.equal((await send(applicant, "POST", "/api/training/upload", start)).status, 403);
    const { id, chunk } = (await (await send(ospo, "POST", "/api/training/upload", start)).json()) as { id: string; chunk: number };
    let file: { id: string } | null = null;
    for (let offset = 0; offset < bytes.length; offset += chunk) {
      const response = await hit(base, ospo, `/api/training/upload?id=${id}&offset=${offset}`, { method: "PUT", body: bytes.subarray(offset, offset + chunk) });
      assert.equal(response.status, 200, log());
      file = ((await response.json()) as { file: { id: string } | null }).file;
    }
    const course = { code: "VIDEO", kind: "content", required: false, validityMonths: 12, status: "published", title: "動画の研修", summary: "", url: "", body: "", files: [file!.id] };
    const saved = await send(ospo, "POST", "/api/training/courses", course);
    assert.equal(saved.status, 200, log());
    const { id: courseId } = (await saved.json()) as { id: string };
    const got = Buffer.from(await (await hit(base, applicant, `/api/training/files/${file!.id}`)).arrayBuffer());
    assert.equal(got.equals(bytes), true);
    const middle = await hit(base, applicant, `/api/training/files/${file!.id}`, { headers: { range: "bytes=9000000-9000099" } });
    assert.equal(middle.status, 206);
    assert.equal(Buffer.from(await middle.arrayBuffer()).equals(bytes.subarray(9000000, 9000100)), true);
    assert.equal((await send(applicant, "PUT", `/api/training/courses/${courseId}`, { ...course, version: 1 })).status, 403);
    assert.equal((await send(applicant, "POST", `/api/training/courses/${courseId}`, { action: "complete" })).status, 200);
    assert.match(await (await hit(base, applicant, `/training/${courseId}`)).text(), /受講済み/);
    assert.equal((await hit(base, applicant, `/training/${courseId}/edit`)).status === 200 && (await (await hit(base, applicant, `/training/${courseId}/edit`)).text()).includes("course-title"), false);
  } finally {
    child.kill("SIGTERM");
  }
});

test("デモモードがオフの本番サーバーはロール切替を 403 にし、画面は 500 にしない", { timeout: 120_000 }, async (t) => {
  if (!existsSync(".next/BUILD_ID")) {
    t.skip("先に npm run build が必要です");
    return;
  }
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const databaseUrl = await prepareDatabase("sweep_off");
  const { child, log } = startServer(port, databaseUrl, false);
  try {
    await waitForServer(child, base);
    const jar: Jar = new Map();
    const login = await hit(base, jar, "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "yamada@example.com", password: "demo" }),
    });
    await assertNoServerError(login, "demo off login");
    assert.equal(login.status, 200);
    const byId = await hit(base, new Map(), "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: "55555555-5555-4555-8555-555555555555" }),
    });
    assert.equal(byId.status, 404);
    const direct = await hit(base, jar, "/api/auth/act-as", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: "11111111-1111-4111-8111-111111111111" }),
    });
    await assertNoServerError(direct, "demo off act-as");
    assert.equal(direct.status, 403);
    for (const lang of ["ja", "en"] as const) {
      jar.set("ospo_lang", lang);
      for (const pathName of ["/", "/applications", "/projects", "/settings", "/login", "/qualifications", "/tickets", "/events", "/amounts", "/training", "/account", "/licenses"]) {
        await assertNoServerError(await hit(base, jar, pathName), `${lang} demo off ${pathName}`);
      }
    }
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : error}\n${log().slice(-1500)}`);
  } finally {
    child.kill("SIGKILL");
  }
});

test("押すと拒まれる操作は、権限が1つだけの利用者の画面に出ない", { timeout: 120_000 }, async (t) => {
  if (!existsSync(".next/BUILD_ID")) {
    t.skip("先に npm run build が必要です");
    return;
  }
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const databasePath = await prepareDatabase("sweep_capability");
  const { child, log } = startServer(port, databasePath, false);
  let db: DatabaseSync | undefined;
  try {
    await waitForServer(child, base);
    const jar: Jar = new Map([["ospo_lang", "ja"]]);
    const login = await hit(base, jar, "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "takahashi@example.com", password: "demo" }),
    });
    assert.equal(login.status, 200);
    db = new DatabaseSync(databasePath);
    db.function("now", () => new Date().toISOString());
    db.exec(`
      pragma busy_timeout = 5000;
      insert into roles (id, label_ja, label_en, customized) values ('single', '単独', 'Single', 1);
      update user_role_assignments set role_id = 'single' where user_id = '44444444-4444-4444-8444-444444444444';
      insert into tickets (id, title, body, requester_id, status)
        values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '相談', '本文', '11111111-1111-4111-8111-111111111111', 'new');
      insert into contribution_notifications (id, developer_id, project_id, content, status, fiscal_year)
        select 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', id, '届け出', 'notified', 2026 from projects limit 1;
    `);
    const hold = db.prepare("insert into role_capabilities (role_id, capability_id) values ('single', ?)");
    const cases = [
      ["/tickets/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "ticket.manage", 'id="ticketAnswer"', "application.create.on_behalf", 'id="ticketTarget"'],
      ["/contribution-notes", "note.manage", ">記録済みにする<", "application.create.on_behalf", ">通常申請へ切り替える<"],
      ["/amounts/import", "amounts.read", 'href="/amounts"', "amounts.manage", 'type="file"'],
      ["/settings", "users.manage", "tanaka@example.com", "users.roles.assign", 'id="newName"'],
    ] as const;
    const refused: string[] = [];
    for (const [pathName, capability, always, second, offered] of cases) {
      const page = async () => assertNoServerError(await hit(base, jar, pathName), pathName);
      db.exec("delete from role_capabilities where role_id = 'single'");
      hold.run(capability);
      const alone = await page();
      assert.equal(alone.includes(always), true, `${pathName} ${always}`);
      if (alone.includes(offered)) refused.push(pathName);
      hold.run(second);
      const both = await page();
      assert.equal(both.includes(offered), true, `${pathName} ${offered} with ${second}`);
    }
    assert.deepEqual(refused, []);
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : error}\n${log().slice(-1500)}`);
  } finally {
    db?.close();
    child.kill("SIGKILL");
  }
});

test("資格が複数ある既存DBへ上げても本番サーバーは 500 を返さず、金額一覧は権限で止まる", { timeout: 180_000 }, async (t) => {
  if (!existsSync(".next/BUILD_ID")) {
    t.skip("先に npm run build が必要です");
    return;
  }
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const databasePath = await prepareDatabase("sweep_upgrade");
  const { readdir, readFile } = await import("node:fs/promises");
  const names = (await readdir(path.join(process.cwd(), "db", "migrations")))
    .filter((file) => file.endsWith(".sql") && file < "012_qualification_accounts.sql")
    .sort();
  const admin = new DatabaseSync(databasePath);
  admin.function("now", () => new Date().toISOString());
  admin.function("ago", () => new Date(Date.now() - 86400000).toISOString());
  admin.function("ahead", () => new Date(Date.now() + 86400000).toISOString());
  admin.exec("pragma foreign_keys = ON");
  admin.exec("create table if not exists schema_migrations (name text primary key, applied_at text not null default (''))");
  for (const file of names) {
    const sqlText = await readFile(path.join(process.cwd(), "db", "migrations", file), "utf8");
    let current = "";
    let depth = 0;
    const statements: string[] = [];
    for (const line of sqlText.split("\n")) {
      current += `${line}\n`;
      if (/\bbegin\b/i.test(line)) depth += 1;
      if (/\bend\b/i.test(line)) depth = Math.max(0, depth - 1);
      if (depth === 0 && line.trim().endsWith(";")) {
        const statement = current.trim().replace(/;$/, "").trim();
        if (statement.replace(/--.*$/gm, "").trim()) statements.push(statement);
        current = "";
      }
    }
    for (const statement of statements) {
      const body = statement.replace(/^\s*--.*$/gm, "").trim();
      if (!body) continue;
      const add = /^alter\s+table\s+(\w+)\s+add\s+column\s+(?:if\s+not\s+exists\s+)?(\w+)/i.exec(body);
      if (add) {
        const columns = admin.prepare(`pragma table_info(${add[1]})`).all() as { name: string }[];
        if (columns.some((column) => column.name === add[2])) continue;
      }
      admin.exec(add ? body.replace(/\bif\s+not\s+exists\b/i, "") : statement);
    }
    admin.prepare("insert into schema_migrations (name, applied_at) values (?, ?)").run(file, new Date().toISOString());
  }
  admin.exec(`
    insert into users (id, email, name, role, department, manager_id) values
      ('11111111-1111-4111-8111-111111111111', 'tanaka@example.com', 'Misaki Tanaka', 'developer', '開発部', '22222222-2222-4222-8222-222222222222'),
      ('22222222-2222-4222-8222-222222222222', 'suzuki@example.com', 'Sho Suzuki', 'manager', '開発部', null),
      ('33333333-3333-4333-8333-333333333333', 'sato@example.com', 'Ren Sato', 'ospo', 'オープンソース推進室', null),
      ('44444444-4444-4444-8444-444444444444', 'takahashi@example.com', 'Aoi Takahashi', 'legal', '法務部', null),
      ('55555555-5555-4555-8555-555555555555', 'yamada@example.com', 'Ichiro Yamada', 'admin', '情報システム部', null);
    insert into qualifications (id, developer_id, status, manager_id, note, account_usage_confirmed, granted_at, expires_at, created_at)
    values
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', '11111111-1111-4111-8111-111111111111', 'qualified', '22222222-2222-4222-8222-222222222222', '最初の資格', 1, '2025-11-21T00:00:00.000Z', '2026-11-21T00:00:00.000Z', '2025-11-21T00:00:00.000Z'),
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', '11111111-1111-4111-8111-111111111111', 'qualified', '22222222-2222-4222-8222-222222222222', '更新した資格', 1, '2026-12-21T00:00:00.000Z', '2027-11-21T00:00:00.000Z', '2026-12-21T00:00:00.000Z');
    insert into amounts (id, fiscal_year, category, title, counterparty, amount_jpy, occurred_on, reference_no, note, source_kind, source_label, imported_at, created_by)
    values ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 2026, 'sponsor', '漏れてはいけない協賛', 'Example', 88000, '2026-05-01', 'R-1', '', 'manual', '手入力', '2026-05-01T00:00:00.000Z', '33333333-3333-4333-8333-333333333333');
  `);
  admin.prepare("update users set password_hash = ?").run(hashPassword("demo"));
  admin.close();

  const { child, log } = startServer(port, databasePath, false);
  try {
    await waitForServer(child, base);
    const health = await fetch(`${base}/api/health`);
    await assertNoServerError(health, "upgrade health");
    assert.equal(health.status, 200);

    const roles = [
      ["developer", "tanaka@example.com", false],
      ["manager", "suzuki@example.com", false],
      ["legal", "takahashi@example.com", false],
      ["ospo", "sato@example.com", true],
      ["admin", "yamada@example.com", true],
    ] as const;
    for (const [role, email, allowed] of roles) {
      const jar: Jar = new Map();
      const login = await hit(base, jar, "/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password: "demo" }),
      });
      await assertNoServerError(login, `${role} upgrade login`);
      assert.equal(login.status, 200);
      for (const lang of ["ja", "en"] as const) {
        jar.set("ospo_lang", lang);
        for (const pathName of ["/", "/qualifications", "/events", "/applications", "/projects", "/tickets", "/training", "/amounts", "/amounts/new", "/amounts/import", "/settings", "/account", "/licenses"]) {
          const response = await hit(base, jar, pathName);
          const body = await assertNoServerError(response, `${lang} ${role} ${pathName}`);
          if (pathName === "/amounts") {
            assert.equal(body.includes("漏れてはいけない協賛"), allowed, `${role} amounts leak`);
            if (!allowed) {
              assert.equal(body.includes("金額を見る権限がありません") || body.includes("You cannot view amounts"), true);
            }
          }
          if (pathName === "/events" && lang === "ja") {
            assert.equal(body.includes("公開する"), false);
            assert.equal(body.includes("公開中のイベント"), false);
          }
        }
      }
      const sample = await hit(base, jar, "/api/amounts/sample");
      await assertNoServerError(sample, `${role} amounts sample`);
      assert.equal(sample.status, allowed ? 200 : 403);
      const created = await hit(base, jar, "/api/amounts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fiscalYear: 2026, category: "sponsor", title: "権限", amountJpy: 1000, occurredOn: "2026-05-02" }),
      });
      await assertNoServerError(created, `${role} amounts create`);
      assert.equal(created.status, allowed ? 200 : 403);
    }

    const check = new DatabaseSync(databasePath);
    try {
      const applied = check.prepare("select name from schema_migrations where name >= '012' order by name").all() as { name: string }[];
      assert.deepEqual(
        applied.map((row) => row.name),
        (await readdir(path.join(process.cwd(), "db", "migrations"))).filter((file) => file.endsWith(".sql") && file >= "012").sort(),
      );
    } finally {
      check.close();
    }
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : error}\n${log().slice(-1500)}`);
  } finally {
    child.kill("SIGKILL");
  }
});

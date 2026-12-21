import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import pg from "pg";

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

async function prepareDatabase(name: string): Promise<string> {
  const configured = process.env.OSPO_ROUTE_DATABASE_URL?.trim();
  const url = configured || `postgres://ospo:repro@127.0.0.1:5433/${name}`;
  if (configured) return url;
  const admin = new pg.Client({ connectionString: "postgres://ospo:repro@127.0.0.1:5433/postgres" });
  try {
    await admin.connect();
    await admin.query(`drop database if exists ${name}`);
    await admin.query(`create database ${name}`);
    return url;
  } catch {
    return "";
  } finally {
    await admin.end().catch(() => undefined);
  }
}

function startServer(port: number, databaseUrl: string, demoMode: boolean): { child: ChildProcess; log: () => string } {
  const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    OSPO_DEMO_MODE: demoMode ? "true" : "false",
    OSPO_SEED_DEMO: "true",
    DATABASE_URL: databaseUrl,
    CURSOR_APP_ID: "",
  };
  delete env.OSPO_DB;
  const child = spawn(process.execPath, [nextBin, "start", "-p", String(port)], {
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

const PAGES = [
  "/",
  "/login",
  "/applications",
  "/applications/new",
  "/applications/new?type=contribution",
  "/applications/new?type=publication",
  "/projects",
  "/qualifications",
  "/contribution-notes",
  "/tickets",
  "/events",
  "/amounts",
  "/amounts/new",
  "/amounts/import",
  "/settings",
  "/training",
];

test("本番ビルドの主要画面と操作は日本語でも英語でも 500 を返さない", { timeout: 180_000 }, async (t) => {
  if (!existsSync(".next/BUILD_ID")) {
    t.skip("先に npm run build が必要です");
    return;
  }
  const port = 3461;
  const base = `http://127.0.0.1:${port}`;
  const databaseUrl = await prepareDatabase("sweep_on");
  const { child, log } = startServer(port, databaseUrl, true);
  try {
    await waitForServer(child, base);
    const jar: Jar = new Map();
    const loginPage = await hit(base, jar, "/login");
    const loginHtml = await assertNoServerError(loginPage, "GET /login");
    assert.equal(loginHtml.includes("田中 美咲"), false);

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
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : error}\n${log().slice(-1500)}`);
  } finally {
    child.kill("SIGKILL");
  }
});

test("デモモードがオフの本番サーバーはロール切替を 403 にし、画面は 500 にしない", { timeout: 120_000 }, async (t) => {
  if (!existsSync(".next/BUILD_ID")) {
    t.skip("先に npm run build が必要です");
    return;
  }
  const port = 3462;
  const base = `http://127.0.0.1:${port}`;
  const databaseUrl = await prepareDatabase("sweep_off");
  const { child, log } = startServer(port, databaseUrl, false);
  try {
    await waitForServer(child, base);
    const jar: Jar = new Map();
    const login = await hit(base, jar, "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: "55555555-5555-4555-8555-555555555555" }),
    });
    await assertNoServerError(login, "demo off login");
    assert.equal(login.status, 200);
    const direct = await hit(base, jar, "/api/auth/act-as", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: "11111111-1111-4111-8111-111111111111" }),
    });
    await assertNoServerError(direct, "demo off act-as");
    assert.equal(direct.status, 403);
    for (const lang of ["ja", "en"] as const) {
      jar.set("ospo_lang", lang);
      for (const pathName of ["/", "/applications", "/projects", "/settings", "/login", "/qualifications", "/tickets", "/events", "/amounts", "/training"]) {
        await assertNoServerError(await hit(base, jar, pathName), `${lang} demo off ${pathName}`);
      }
    }
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : error}\n${log().slice(-1500)}`);
  } finally {
    child.kill("SIGKILL");
  }
});

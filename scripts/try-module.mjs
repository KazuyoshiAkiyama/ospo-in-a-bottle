// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
// Registers modules/_template in a copy of the repository, as CONTRIBUTING.md describes, and runs the production build.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { createServer } from "node:net";
import { homedir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

// Not a name that a real module would take.
const ID = "tryout";

const cache = path.join(homedir(), ".cache");
mkdirSync(cache, { recursive: true });
const copy = mkdtempSync(path.join(cache, "ospo-try-module-"));
const at = (file) => path.join(copy, file);
const run = async (command, ...args) => {
  const [code] = await once(spawn(command, args, { cwd: copy, stdio: "inherit" }), "exit");
  assert.equal(code, 0, `${command} ${args.join(" ")} failed`);
};
const servers = new Set();

function edit(file, ...changes) {
  let text = readFileSync(at(file), "utf8");
  for (const [from, to] of changes) {
    assert.ok(text.includes(from), `${file} has no ${from}`);
    text = text.replace(from, to);
  }
  writeFileSync(at(file), text);
}

function copyRepository() {
  for (const file of execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" }).trim().split("\n")) {
    if (existsSync(file)) cpSync(file, at(file));
  }
  execFileSync("cp", ["-a", ...(process.platform === "linux" ? ["--reflink=auto"] : []), "node_modules", at("node_modules")]);
}

async function register() {
  cpSync(at("modules/_template"), at(`modules/${ID}`), { recursive: true });
  renameSync(at(`modules/${ID}/template.test.tsx`), at(`modules/${ID}/${ID}.test.tsx`));
  for (const name of readdirSync(at(`modules/${ID}`))) {
    const file = at(`modules/${ID}/${name}`);
    writeFileSync(file, readFileSync(file, "utf8").replaceAll("template", ID).replaceAll("Template", "Example").replaceAll("ひな型", "お試し"));
  }
  edit(`modules/${ID}/permission.ts`, [" as Capability", " satisfies Capability"]);
  edit("modules/external.ts", ["import type", `import { manifest as ${ID} } from "./${ID}/manifest";\nimport type`], ["external = [", `external = [${ID}, `]);
  for (const kind of ["routes", "services"]) {
    edit(`modules/${kind}.ts`, ["import type", `import { ${kind} as ${ID} } from "./${ID}/${kind}";\nimport type`], [">> = {", `>> = { ${ID},`]);
  }
  edit("config/plugins.yaml", ["\nadapters:", `\n  ${ID}: false\nadapters:`]);
  for (const role of ["ospo", "admin"]) {
    edit("config/roles.yaml", [new RegExp(`- id: ${role}\\n[^]*?capabilities:\\n`).exec(readFileSync(at("config/roles.yaml"), "utf8"))[0], `$&      - ${ID}.read\n`]);
  }
  appendFileSync(at(".github/CODEOWNERS"), `/modules/${ID}/ @KazuyoshiAkiyama @your-github-account\n`);
  await run("npm", "run", "roles:generate");
}

async function freePort() {
  const probe = createServer().listen(0, "127.0.0.1");
  await new Promise((resolve) => probe.once("listening", resolve));
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function start(on) {
  const org = at(`org-${on}`);
  mkdirSync(path.join(org, "config"), { recursive: true });
  writeFileSync(path.join(org, "config/plugins.yaml"), `modules: { ${ID}: ${on} }\n`);
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ["server.js"], {
    cwd: at(".next/standalone"),
    env: {
      ...process.env, PORT: String(port), HOSTNAME: "127.0.0.1", APP_BASE_URL: base, OSPO_ORG_DIR: org, OSPO_DB: "", OSPO_DB_PATH: at(`data-${on}.sqlite`),
      OSPO_ARCHIVE_DIR: at(`archives-${on}`), OSPO_DEMO_MODE: "true", OSPO_SEED_DEMO: "true", DEV_LOGIN_PASSWORD: "demo",
    },
    stdio: "inherit",
  });
  servers.add(server);
  await until(async () => (await fetch(`${base}/api/health`)).ok, "the server does not answer");
  const get = async (name, url, locale = "ja") => {
    const login = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { origin: base, "content-type": "application/json" }, body: JSON.stringify({ email: `${name}@example.com`, password: "demo" }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
    const response = await fetch(base + url, { headers: { cookie: `${cookie}; ospo_lang=${locale}` } });
    return { status: response.status, text: await response.text() };
  };
  return { get, query: (sql) => new DatabaseSync(at(`data-${on}.sqlite`), { readOnly: true }).prepare(sql).all() };
}

async function until(check, message) {
  for (let tries = 0; tries < 100; tries += 1) {
    if (await check().catch(() => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(message);
}

try {
  copyRepository();
  await register();
  await run("npm", "run", "build:cli");
  await Promise.all([
    run("npx", "next", "build"),
    run("npm", "run", "test:file", "tests/modules.test.ts", "tests/capabilities.test.ts", `modules/${ID}/${ID}.test.tsx`),
  ]);

  const [on, off] = await Promise.all([start(true), start(false)]);
  const sent = "select title from notifications where title = 'お試しの週次のお知らせ'";
  await until(async () => on.query(sent).length === 1, "the recurring job sent no notification");
  const home = await on.get("sato", "/");
  assert.match(home.text, /<h2>お試し<\/h2>/);
  assert.match(home.text, /お試しの週次のお知らせ/);
  assert.match((await on.get("sato", "/", "en")).text, /Weekly notice of the tryout/);
  assert.equal((await on.get("sato", `/${ID}`)).status, 200);
  assert.equal((await on.get("sato", `/api/${ID}`)).status, 200);
  assert.doesNotMatch((await on.get("tanaka", "/")).text, /<h2>お試し<\/h2>|お試しの週次のお知らせ/);
  assert.equal((await on.get("tanaka", `/api/${ID}`)).status, 403);

  assert.doesNotMatch((await off.get("sato", "/")).text, /<h2>お試し<\/h2>|お試しの週次のお知らせ/);
  assert.equal((await off.get("sato", `/${ID}`)).status, 404);
  assert.equal((await off.get("sato", `/api/${ID}`)).status, 404);
  assert.deepEqual(off.query(`select 1 from jobs where kind = '${ID}-weekly'`), []);
  assert.equal(on.query(sent).length, 1);
  console.log("The example module works: home card, notification, recurring job, page, and API. Turned off, it leaves nothing.");
} finally {
  for (const server of servers) server.kill();
  rmSync(copy, { recursive: true, force: true });
}

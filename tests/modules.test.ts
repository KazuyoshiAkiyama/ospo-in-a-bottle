// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import { parse } from "yaml";
import { manifest as template } from "../modules/_template/manifest";
import { moduleRoutes } from "../modules/routes";
import { moduleServices } from "../modules/services";
import { MODULE_API } from "../modules/types";
import { ALL_MODULES, externalManifests, folderManifests, manifests, moduleRewrites, routeOf } from "../modules/manifests";
import { loadRolesFile } from "../src/server/config";
import { sql } from "../src/server/db";
import { seedDemoIfEmpty } from "../src/server/demo-seed";
import { coreTools } from "../src/server/mcp/tools-core";
import { featureTools } from "../src/server/mcp/tools-features";
import { listNotices } from "../src/server/notices";
import { actorOf } from "../src/server/users";
import { runDueJobs, scheduleModuleJobs } from "../src/server/jobs";
import { moduleCards } from "../src/server/module-cards";
import { sendModuleNotice } from "../src/server/module-notices";
import { inDisabledModule, loadModules } from "../src/server/modules";
import { CAPABILITIES, defaultCapabilities } from "../src/shared/capabilities";
import { noticeTitle } from "../src/shared/messages";
import { resetDb } from "./helpers";
import { mobileTabs, navigationFor } from "../src/shared/navigation";

const DEFAULTS: Record<string, boolean> = { ...ALL_MODULES, mcp: false, ...Object.fromEntries(externalManifests.map(({ id }) => [id, false])) };
const copy = new Proxy({}, { get: (_, key) => String(key) }) as Parameters<typeof navigationFor>[1];
const bundle = path.resolve("dist", "ospo.mjs");
const directory = mkdtempSync(path.join(tmpdir(), "ospo-modules-"));
process.on("exit", () => rmSync(directory, { recursive: true, force: true }));

afterEach(() => {
  delete process.env.OSPO_MODULES;
});

function ospo(args: string[], env: Record<string, string> = {}) {
  return spawnSync(process.execPath, [bundle, ...args], { env: { ...process.env, ...env }, maxBuffer: 1 << 24 });
}

function initialize(name: string, ...args: string[]): string {
  const target = mkdtempSync(path.join(directory, name));
  const result = ospo(["init", "--image", "example.com/ospo:1.2.3", ...args]);
  assert.equal(result.status, 0, String(result.stderr));
  assert.equal(spawnSync("tar", ["-x", "-C", target], { input: result.stdout }).status, 0);
  return target;
}

test("初期値は、MCP と外部のモジュールだけが無効", () => {
  assert.deepEqual(loadModules(), DEFAULTS);
});

test("無効なモジュールのページと API は閉じ、名前の似たパスは閉じない", () => {
  process.env.OSPO_MODULES = "events=off";
  for (const open of ["/", "/eventsx", "/api/eventsx", "/applications", "/api/tickets"]) assert.equal(inDisabledModule(open), false, open);
  for (const closed of ["/events", "/events/1", "/events?tab=1", "/events#top", "/EVENTS/1", "/api/events"]) assert.equal(inDisabledModule(closed), true, closed);
});

test("ブログ、ライブラリ、CFP のどの組み合わせでも、切ったモジュールの経路だけが閉じ、共通の API は両方を切ったときだけ閉じる", () => {
  const own = { blog: ["/blog", "/blog/unsubscribe", "/api/blog/subscription"], library: ["/library", "/library/new"], cfp: ["/cfp/1", "/api/cfp/drafts"] };
  const keys = Object.keys(own) as (keyof typeof own)[];
  for (let bits = 0; bits < 8; bits += 1) {
    const on = Object.fromEntries(keys.map((key, at) => [key, Boolean(bits & (1 << at))])) as Record<keyof typeof own, boolean>;
    process.env.OSPO_MODULES = keys.map((key) => `${key}=${on[key] ? "on" : "off"}`).join(",");
    for (const key of keys) for (const route of own[key]) assert.equal(inDisabledModule(route), !on[key], `${process.env.OSPO_MODULES} ${route}`);
    for (const route of ["/api/articles", "/api/articles/1"]) assert.equal(inDisabledModule(route), !on.blog && !on.library, `${process.env.OSPO_MODULES} ${route}`);
    assert.equal(inDisabledModule("/events"), false);
    const menu = navigationFor(new Set(CAPABILITIES.map(({ id }) => id)), copy, 0, loadModules()).flatMap(({ items }) => items.map(({ href }) => href));
    assert.deepEqual(["/blog", "/library"].filter((href) => menu.includes(href)), (["blog", "library"] as const).filter((key) => on[key]).map((key) => `/${key}`));
  }
});

test("すべてのページと API は、モジュールか本体のどちらかに属する", () => {
  const core = ["/account", "/guide", "/licenses", "/login", "/settings", "/tickets", "/api/account", "/api/archives", "/api/auth", "/api/health", "/api/roles", "/api/settings", "/api/tickets", "/api/users"];
  const folders = (at: string) => readdirSync(path.join("app", at), { withFileTypes: true }).filter((entry) => entry.isDirectory() && entry.name !== "api").map(({ name }) => `${at}/${name}`);
  const owned = manifests.flatMap(({ paths }) => [...paths]);
  assert.deepEqual([...folders(""), ...folders("/api")].filter((route) => !owned.includes(route)).sort(), [...core, "/m", "/api/m"].sort());
  const inFolders = folderManifests.flatMap(({ paths }) => [...paths]);
  for (const route of owned) assert.equal(existsSync(path.join("app", route)), !inFolders.includes(route), route);
});

test("フォルダーのモジュールは、マニフェストに書いた経路をすべて処理し、自分の経路だけを使う", () => {
  for (const { id, paths, pages, apiRoutes } of folderManifests) {
    const routes = moduleRoutes[id];
    assert.ok(routes, `add ${id} to modules/routes.ts`);
    assert.deepEqual(Object.keys({ ...routes.pages, ...routes.publicPages }).sort(), [...pages].sort(), id);
    assert.deepEqual(Object.keys({ ...routes.api, ...routes.publicApi }).sort(), [...apiRoutes].sort(), id);
    const handled = [routes.pages, routes.publicPages, routes.api, routes.publicApi].flatMap((group) => Object.keys(group ?? {}));
    const shapes = handled.map((route) => route.replace(/:\w+/g, ":"));
    assert.deepEqual(shapes.filter((shape, index) => shapes.indexOf(shape) !== index), [], `${id}: list each route once, either signed-in or public`);
    for (const route of handled) assert.match(route, /^(\/([a-z0-9-]+|:\w+))+$/, route);
    for (const route of [...pages, ...apiRoutes]) assert.ok(paths.some((at) => route === at || route.startsWith(`${at}/`)), route);
  }
});

test("モジュールの依存先は存在し、サービスは登録され、MCP のツールとジョブの名前は重ならない", () => {
  const ids = manifests.map(({ id }) => id as string);
  for (const { id, dependsOn } of manifests) for (const other of dependsOn) assert.ok(ids.includes(other), `${id} depends on ${other}, which does not exist`);
  for (const { id } of folderManifests) {
    assert.equal(existsSync(path.join("modules", id, "services.ts")), id in moduleServices, `add ${id} to modules/services.ts`);
  }
  for (const { id } of externalManifests) {
    for (const [kind, { everyHours = 1 }] of Object.entries(moduleServices[id]?.jobs ?? {})) {
      assert.ok(kind.startsWith(`${id}-`), `start the job ${kind} with ${id}-`);
      assert.ok(everyHours >= 1, `set everyHours of ${kind} to 1 or more`);
    }
  }
  const names = [...coreTools(), ...featureTools()].map(({ name }) => name);
  assert.deepEqual(names.filter((name, index) => names.indexOf(name) !== index), [], "MCP tools with the same name");
});

test("外部のモジュールは、初期状態が無効で、名前の付け方と登録がそろっている", () => {
  const folders = readdirSync("modules", { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith("_")).map(({ name }) => name);
  assert.deepEqual(folders.sort(), folderManifests.map(({ id }) => id as string).sort(), "add the folder to modules/external.ts");
  const { modules } = parse(readFileSync("config/plugins.yaml", "utf8")) as { modules: Record<string, boolean> };
  assert.deepEqual(Object.keys(modules).sort(), manifests.map(({ id }) => id as string).sort(), "list every module in config/plugins.yaml");
  const owners = readFileSync(".github/CODEOWNERS", "utf8").split("\n");
  for (const manifest of [...externalManifests, template]) {
    const { id, api, owner, paths, areas, capabilities, menu, notices } = manifest;
    assert.equal(api, MODULE_API, `${id}: update the module to the module API ${MODULE_API}, and then change api in its manifest`);
    for (const [kind, title] of Object.entries(notices)) {
      assert.ok(kind.startsWith(`${id}-`), `start the notification ${kind} with ${id}-`);
      assert.ok(title.ja.trim() && title.en.trim(), kind);
    }
    assert.match(id, /^[a-z][a-z0-9-]*$/);
    assert.deepEqual([...paths], [`/${id}`, `/api/${id}`], id);
    assert.deepEqual(areas.map((area) => area.id), [id]);
    for (const capability of capabilities) assert.ok(capability.id.startsWith(`${id}.`) && capability.area === id, capability.id);
    for (const { href, needs } of menu) {
      assert.ok((manifest.pages as readonly string[]).includes(href), `${id}: the menu opens ${href}, which is not in pages`);
      assert.ok(href === `/${id}` || href.startsWith(`/${id}/`), href);
      assert.ok(capabilities.some((capability) => capability.id === needs), `${id}: the menu needs ${needs}, which the manifest does not list`);
    }
    if (manifest === template) continue;
    for (const [kind, title] of Object.entries(notices)) assert.equal(noticeTitle(title.ja, "en"), title.en, `${kind}: another notification has the title ${title.ja}`);
    assert.equal(modules[id], false, `set ${id} to false in config/plugins.yaml`);
    assert.ok(owners.some((line) => line.startsWith(`/modules/${id}/ `) && line.endsWith(` @${owner}`)), `add ${id} to .github/CODEOWNERS`);
  }
});

test("固定の経路は、名前を受け取る経路より先に選ばれる", () => {
  const order = moduleRewrites().map(({ source }) => source);
  assert.ok(order.indexOf("/blog/new") < order.indexOf("/blog/:slug"));
  assert.deepEqual(routeOf("pages", ["blog", String(folderManifests[0]!.pages.indexOf("/blog/:slug")), "a b"]), { id: "blog", route: "/blog/:slug", params: { slug: "a b" } });
  for (const path of [["none", "0"], ["blog", "99"], ["blog", "x"], ["blog"]]) assert.equal(routeOf("pages", path), null);
});

test("無効なモジュールのページは、メニューに出ない", () => {
  const held = defaultCapabilities(loadRolesFile(), ["admin", "developer"]);
  for (const { id, paths } of manifests) {
    const modules = { ...ALL_MODULES, [id]: false };
    const links = [...navigationFor(held, copy, 0, modules).flatMap(({ items }) => items), ...mobileTabs(held, copy, 0, modules)];
    assert.deepEqual(links.filter(({ href }) => paths.some((prefix) => href.startsWith(prefix))), [], id);
  }
});

test("init の2つのプリセットは、選んだモジュールだけを有効にし、サインインの値を書けば check を通る", () => {
  for (const [preset, on] of [["intake", ["community"]], ["requests", ["community", "requests"]]] as const) {
    const target = initialize(preset, "--preset", preset);
    const { modules } = parse(readFileSync(path.join(target, "org/config/plugins.yaml"), "utf8"));
    assert.deepEqual(modules, Object.fromEntries(Object.entries(DEFAULTS).filter(([id, value]) => (on as readonly string[]).includes(id) !== value).map(([id, value]) => [id, !value])));
    assert.deepEqual(readdirSync(path.join(target, "org/config")).sort(), ["auth.yaml", "plugins.yaml", "site.yaml"]);
    const env = { OSPO_ORG_DIR: path.join(target, "org") };
    const unfinished = ospo(["check"], env);
    assert.equal(unfinished.status, 1);
    assert.match(String(unfinished.stderr), /auth\.yaml: oidc\.clientId is empty/);
    writeFileSync(path.join(target, "org/config/auth.yaml"), 'provider: oidc\noidc: { issuer: "https://idp.example.com", clientId: "portal" }\n');
    const finished = ospo(["check"], env);
    assert.equal(finished.status, 0, String(finished.stderr));
  }
});

test("init で初期値と同じ組み合わせを選んでも、check を通る", () => {
  const target = initialize("defaults", "--preset", "requests", "--with", "events,cfp,blog,library,amounts");
  assert.equal(parse(readFileSync(path.join(target, "org/config/plugins.yaml"), "utf8")).modules, null);
  writeFileSync(path.join(target, "org/config/auth.yaml"), "provider: dev\n");
  const { status, stderr } = ospo(["check"], { OSPO_ORG_DIR: path.join(target, "org") });
  assert.equal(status, 0, String(stderr));
  writeFileSync(path.join(target, "org/config/plugins.yaml"), "modules: { blog: false }\n");
  const { stdout } = ospo(["init", "--image", "example.com/ospo:1.2.3", "--preset", "intake"], { OSPO_ORG_DIR: path.join(target, "org") });
  const again = spawnSync("tar", ["-xO", "org/config/plugins.yaml"], { input: stdout });
  assert.equal(parse(String(again.stdout)).modules.blog, false);
});

test("check は、すべての誤りを一度に示す", () => {
  const target = initialize("errors", "--preset", "intake");
  const env = { OSPO_ORG_DIR: path.join(target, "org"), APP_BASE_URL: "https://ospo.example.com/" };
  writeFileSync(path.join(target, "org/config/auth.yaml"), "provider: oidc\noidc: { issuer: idp }\n");
  writeFileSync(path.join(target, "org/config/plugins.yaml"), "modules: { requests: false }\nadapters: { notifier: slack, archive: s3 }\n");
  const { status, stderr } = ospo(["check"], env);
  assert.equal(status, 1);
  for (const expected of ["APP_BASE_URL must be", "clientId is empty", "issuer must be", "slack", "s3", "events needs requests"]) assert.ok(String(stderr).includes(expected), expected);
  writeFileSync(path.join(target, "org/config/plugins.yaml"), 'modules: { requests: "yes", events: 1 }\n');
  assert.match(String(ospo(["check"], env).stderr), /modules\.requests must be[^]*modules\.events must be/);
});

test("check は、綴りを誤ったモジュール名で失敗する", () => {
  const target = initialize("spelling", "--preset", "intake");
  writeFileSync(path.join(target, "org/config/auth.yaml"), "provider: dev\n");
  writeFileSync(path.join(target, "org/config/plugins.yaml"), "modules: { comunity: false }\n");
  const { status, stdout, stderr } = ospo(["check"], { OSPO_ORG_DIR: path.join(target, "org") });
  assert.equal(status, 1);
  assert.match(String(stderr), /modules\.comunity is not in the defaults/);
  assert.equal(String(stdout), "");
});

test("旧版の features の中身は、modules の下へそのまま移せて、古いキーが残っていると起動の前に止まる", () => {
  const target = initialize("features", "--preset", "requests");
  writeFileSync(path.join(target, "org/config/auth.yaml"), "provider: dev\n");
  const file = path.join(target, "org/config/plugins.yaml");
  const env = { OSPO_ORG_DIR: path.join(target, "org") };
  for (const off of ["blog", "library", "cfp", "community"]) {
    const switches = ["blog", "library", "cfp", "community", "mcp"].map((key) => `  ${key}: ${key !== off && key !== "mcp"}\n`).join("");
    writeFileSync(file, `modules:\n${switches}`);
    assert.equal(ospo(["check"], env).status, 0, off);
    process.env.OSPO_ORG_DIR = env.OSPO_ORG_DIR;
    assert.deepEqual(loadModules(), { ...DEFAULTS, [off]: false });
    delete process.env.OSPO_ORG_DIR;
    writeFileSync(file, `notifier: smtp\narchive: local-dir\nfeatures:\n${switches}`);
    const { status, stderr } = ospo(["check"], env);
    assert.equal(status, 1);
    assert.match(String(stderr), /features is now modules[^]*notifier is now adapters\.notifier[^]*archive is now adapters\.archive/);
  }
});

test("モジュールを切っていても、デモのデータを入れられる", async () => {
  process.env.OSPO_MODULES = manifests.map(({ id }) => `${id}=off`).join(",");
  process.env.OSPO_SEED_DEMO = "true";
  await resetDb();
  await sql("pragma foreign_keys = OFF");
  await sql("delete from users");
  await sql("pragma foreign_keys = ON");
  await seedDemoIfEmpty();
  assert.ok(Number((await sql<{ n: number }>("select count(*) as n from users"))[0]!.n) > 0);
  assert.equal(Number((await sql<{ n: number }>("select count(*) as n from events"))[0]!.n), 0);
  const links = async () => (await listNotices(actorOf("tanaka"))).filter(({ href }) => href?.startsWith("/applications")).length;
  assert.equal(await links(), 0);
  delete process.env.OSPO_MODULES;
  assert.ok((await links()) > 0);
});

test("失敗したカードと返ってこないカードは省き、カードの権限がない人には出さない", async () => {
  await resetDb();
  const load = moduleRoutes.blog!.homeCard!.load;
  const ids = async (actor = actorOf("tanaka")) => (await moduleCards(actor, "ja")).map(({ id }) => id);
  try {
    assert.deepEqual(await ids(), ["blog", "library"]);
    assert.deepEqual(await ids({ ...actorOf("tanaka"), capabilities: new Set(["library.read"]) }), ["library"]);
    process.env.OSPO_MODULES = "library=off";
    assert.deepEqual(await ids(), ["blog"]);
    delete process.env.OSPO_MODULES;
    for (const broken of [async () => Promise.reject(new Error("broken")), () => new Promise<never>(() => {})]) {
      moduleRoutes.blog!.homeCard!.load = broken;
      assert.deepEqual(await ids(), ["library"]);
    }
  } finally {
    moduleRoutes.blog!.homeCard!.load = load;
    delete process.env.OSPO_MODULES;
  }
});

test("定期ジョブは、期間に1件だけ入り、失敗すると1時間後にまた入り、無効なモジュールでは入らない", async () => {
  const services = moduleServices.library!;
  const start = Date.parse("2030-01-01T00:00:00Z");
  const at = (hours: number) => scheduleModuleJobs(new Date(start + hours * 3_600_000));
  const count = async () => Number((await sql<{ n: number }>("select count(*) as n from jobs where kind = 'library-check'"))[0]!.n);
  const mark = (status: string) => sql("update jobs set status = $1 where kind = 'library-check'", [status]);
  moduleServices.library = { ...services, jobs: { "library-check": { run: async () => {}, everyHours: 24 } } };
  try {
    await resetDb();
    process.env.OSPO_MODULES = "library=off";
    await at(0);
    assert.equal(await count(), 0);
    delete process.env.OSPO_MODULES;
    await Promise.all([at(0), at(0)]);
    assert.equal(await count(), 1);
    await at(30);
    assert.equal(await count(), 1, "the first job still waits");
    await mark("done");
    await at(23);
    assert.equal(await count(), 1);
    await at(25);
    assert.equal(await count(), 2);
    await mark("failed");
    await at(25.5);
    assert.equal(await count(), 2);
    await at(26.5);
    assert.equal(await count(), 3);
  } finally {
    moduleServices.library = services;
    delete process.env.OSPO_MODULES;
  }
});

test("無効なモジュールのお知らせは送らず、期限が来たジョブは取り消して残さない", async () => {
  await resetDb();
  const services = moduleServices.library!;
  const seen: string[] = [];
  const listed = externalManifests as (typeof externalManifests)[number][];
  listed.push(template as unknown as (typeof listed)[number]);
  moduleServices.library = { ...services, jobs: { "library-check": { run: async () => void seen.push("run"), cancel: async () => void seen.push("cancel"), everyHours: 24 } } };
  const send = () => sendModuleNotice("template-weekly", { userId: actorOf("tanaka").id, body: "x" });
  const sent = async () => (await listNotices(actorOf("tanaka"))).filter(({ title }) => title === template.notices["template-weekly"].ja).length;
  const jobs = async () => (await sql("select 1 from jobs where kind = 'library-check'")).length;
  try {
    process.env.OSPO_MODULES = "template=off";
    await send();
    assert.equal(await sent(), 0);
    process.env.OSPO_MODULES = "template=on";
    await send();
    assert.equal(await sent(), 1);
    await assert.rejects(sendModuleNotice("template-none", { userId: actorOf("tanaka").id, body: "x" }), /notices in the manifest/);

    await scheduleModuleJobs();
    process.env.OSPO_MODULES = "library=off";
    await runDueJobs();
    assert.deepEqual([seen, await jobs()], [["cancel"], 0]);
    delete process.env.OSPO_MODULES;
    await scheduleModuleJobs();
    await runDueJobs();
    assert.deepEqual([seen, await jobs()], [["cancel", "run"], 1]);
  } finally {
    listed.pop();
    moduleServices.library = services;
  }
});

test("init は、使えない指定を断り、何も出力しない", () => {
  for (const args of [[], ["--preset", "all"], ["--preset", "intake", "--with", "events"], ["--preset", "intake", "--with", "evnets"], ["--preset", "intake", "--tls", "none"], ["--preset", "intake", "--image", "a\n b"]]) {
    const { status, stdout } = ospo(["init", "--image", "ospo:1", ...args]);
    assert.equal(status, 2, args.join(" "));
    assert.equal(stdout.length, 0);
  }
});

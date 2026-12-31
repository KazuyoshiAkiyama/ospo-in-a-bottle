// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { loadAuthFile, loadInquiryCategories, loadPluginsFile } from "../src/server/config";
import { readAllConfig } from "../src/server/config-check";
import { loadModules } from "../src/server/modules";
import { guidePages } from "../src/server/guide";
import { accentCss, loadSite } from "../src/server/site";

let org = "";

function put(file: string, text: string): void {
  mkdirSync(path.dirname(path.join(org, file)), { recursive: true });
  writeFileSync(path.join(org, file), text);
}

beforeEach(() => {
  org = mkdtempSync(path.join(tmpdir(), "ospo-org-"));
  process.env.OSPO_ORG_DIR = org;
});

after(() => {
  delete process.env.OSPO_ORG_DIR;
});

test("組織のファイルに書いた値だけが変わり、書いていない値は初期値のまま", () => {
  readAllConfig();
  const before = { auth: loadAuthFile(), flags: loadModules(), categories: loadInquiryCategories() };
  put("config/auth.yaml", "provider: oidc\noidc:\n  issuer: https://idp.example.com\n  clientId: portal\n  allowedDomains: [example.com]\n");
  put("config/plugins.yaml", "modules:\n  blog: false\n");
  put("config/inquiry-categories.yaml", "categories:\n  - { id: other, label: { ja: その他, en: Other } }\n");
  readAllConfig();
  assert.deepEqual(loadAuthFile(), { provider: "oidc", oidc: { ...before.auth.oidc, issuer: "https://idp.example.com", clientId: "portal", allowedDomains: ["example.com"] } });
  assert.deepEqual(loadModules(), { ...before.flags, blog: false });
  assert.equal(loadPluginsFile().notifier, "log");
  assert.deepEqual(loadInquiryCategories().map((item) => item.id), ["other"]);
  assert.ok(before.categories.length > 1);
});

test("読まれないファイルと、画面で変える設定のファイルは、起動の前にエラーになる", () => {
  for (const [file, message] of [
    ["config/auth.yml", /auth\.yml: the app does not read/],
    ["config/site.YAML", /site\.YAML: the app does not read/],
    ["config/templates/aplication.docx", /aplication\.docx: the app does not read/],
    ["confg/site.yaml", /confg\/site\.yaml: the app does not read/],
    ["site.yaml", /site\.yaml: the app does not read/],
    ["content/ja/50-Policy.md", /50-Policy\.md: a guide page needs a name/],
    ["content/jp/50-policy.md", /jp\/50-policy\.md: a guide page needs a name/],
    ["content/50-policy.md", /content\/50-policy\.md: a guide page needs a name/],
    ["config/roles.yaml", /roles\.yaml: change these values on the settings page/],
    ["config/settings.yaml", /settings\.yaml: change these values/],
    ["config/site.yaml", /site\.yaml: the file must hold keys/],
    ["config/plugins.yaml", /plugins\.yaml: .*must be keys and values/],
  ] as const) {
    org = mkdtempSync(path.join(tmpdir(), "ospo-org-"));
    process.env.OSPO_ORG_DIR = org;
    put(file, file.endsWith("site.yaml") ? "- a\n" : file.endsWith("plugins.yaml") ? "modules: off\n" : "a: 1\n");
    assert.throws(readAllConfig, message);
  }
});

test("設定の値の書き間違いは、起動の前にエラーになる", () => {
  for (const [file, text, message] of [
    ["auth", "provider: oidc", /auth\.yaml: oidc\.clientId is empty/],
    ["auth", "{ provider: oidc, oidc: { clientId: a, issuer: idp.example.com } }", /auth\.yaml: oidc\.issuer must be a URL/],
    ["auth", "{ provider: oidc, oidc: { clientId: a, issuer: http://idp.example.com } }", /auth\.yaml: oidc\.issuer must start with https/],
    ["auth", "oidc: { clientId: a, issuer: https://idp.example.com }", /auth\.yaml: provider is missing/],
    ["auth", "{ provider: dev, oidc: { issuer: https://idp.example.com } }", /auth\.yaml: provider is dev, but the oidc values are set/],
    ["auth", "oidc: { allowedDomains: example.com }", /auth\.yaml: oidc\.allowedDomains must be a list/],
    ["plugins", "modules: { community: flase }", /plugins\.yaml: modules\.community must be true or false/],
    ["site", "accent:\n  light: #7a1fa2", /site\.yaml: accent\.light must be text in quotes/],
    ["project-insight", "cacheTtlHours: daily", /cacheTtlHours must be a number/],
    ["project-insight", "license: { detector: scancod }", /license\.detector must be/],
    ["project-review", 'rereview: { inactivity: { enabled: "on" } }', /inactivity\.enabled must be true or false/],
    ["templates/export", "excel: ours.xlsx", /templates\/ours\.xlsx does not exist/],
    ["workflows/contribution", "applicationType: publication", /files have applicationType contribution/],
    ["workflows/publication", "", /workflows\/publication\.yaml/],
    ["workflows/publication", "{ applicationType: publication, form: publication.json }", /publication has no transitions/],
    ["plugins", "modules: { requests: false }", /the module events needs requests/],
    ["plugins", "features: { blog: false }", /features is now modules/],
    ["plugins", "notifier: smtp", /notifier is now adapters\.notifier/],
    ["auth", "provider: oicd", /auth\.yaml: provider must be oidc or dev/],
    ["auth", 'oidc: { allowedDomains: ["@example.com"] }', /auth\.yaml: allowedDomains/],
    ["plugins", "adapters: { notifier: smtpp }", /plugins\.yaml: .*smtpp/],
    ["plugins", "adapters: { archive: azure_blob }", /plugins\.yaml: .*azure_blob/],
  ] as const) {
    org = mkdtempSync(path.join(tmpdir(), "ospo-org-"));
    process.env.OSPO_ORG_DIR = org;
    put(`config/${file}.yaml`, text);
    assert.throws(readAllConfig, message);
  }
});

test("コンテナーで auth.yaml がない、またはシークレットだけがあるときは、開発用のログインで起動しない", () => {
  org = mkdtempSync(path.join(tmpdir(), "ospo-org-"));
  process.env.OSPO_ORG_DIR = org;
  const keep = { ...process.env };
  const set = (values: Record<string, string>) => {
    for (const name of ["OSPO_IN_CONTAINER", "DEV_LOGIN_PASSWORD", "OSPO_DEMO_MODE", "OIDC_CLIENT_SECRET"]) delete process.env[name];
    Object.assign(process.env, values);
  };
  try {
    set({ OSPO_IN_CONTAINER: "1" });
    assert.throws(readAllConfig, /org\/config\/auth\.yaml is missing/);
    set({ OSPO_IN_CONTAINER: "1", OSPO_DEMO_MODE: "true" });
    assert.doesNotThrow(readAllConfig);
    set({ OSPO_IN_CONTAINER: "1", DEV_LOGIN_PASSWORD: "x", OIDC_CLIENT_SECRET: "s" });
    assert.throws(readAllConfig, /OIDC_CLIENT_SECRET is set, but provider is dev/);
  } finally {
    set({});
    Object.assign(process.env, keep);
  }
});

test("フォームの誤りは、ファイルの名前を示して起動を止める", () => {
  for (const [text, message] of [
    ["{ a", /forms\/contribution\.json/],
    ['{ "schema": { "type": "objet", "properties": {} }, "ui": { "order": [], "fields": {} } }', /contribution\.json of contribution: schema is invalid/],
  ] as const) {
    put("config/forms/contribution.json", text);
    assert.throws(readAllConfig, message);
  }
});

test("読めない組織のフォルダーは、ないものとして扱わない", { skip: process.getuid?.() === 0 }, () => {
  put("config/auth.yaml", "provider: oidc\n");
  chmodSync(org, 0o000);
  try {
    assert.throws(readAllConfig, /EACCES/);
  } finally {
    chmodSync(org, 0o700);
  }
  process.env.OSPO_ORG_DIR = path.join(org, "absent");
  readAllConfig();
});

test("この版にないキーは警告だけにして、起動を止めない", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  put("config/plugins.yaml", "modules:\n  retired: true\n");
  readAllConfig();
  assert.match(String(warn.mock.calls[0]?.arguments[0]), /modules\.retired is not in the defaults/);
});

test("名前と色を変えられ、読みにくい色は理由を示して拒む", () => {
  assert.equal(accentCss(loadSite()), "");
  put("config/site.yaml", 'name: { ja: 例社 OSPO, en: Example OSPO }\naccent: { light: "#7a1fa2", dark: "#ffb300" }\n');
  assert.equal(loadSite().name.ja, "例社 OSPO");
  assert.equal(loadSite().tagline.en, "Open source office");
  const css = accentCss(loadSite());
  assert.match(css, /data-theme="light"\]\{--accent:#7a1fa2;[^}]*--on-accent:#ffffff;\}/);
  assert.match(css, /data-theme="dark"\]\{--accent:#ffb300;[^}]*--on-accent:#161618;/);
  put("config/site.yaml", 'accent: { light: "#7a1fa2" }\n');
  assert.doesNotMatch(accentCss(loadSite()), /dark|html:root\{/);
  put("config/site.yaml", 'accent: { light: "#ffe000" }\n');
  assert.throws(readAllConfig, /site\.yaml: accent\.light #ffe000 is hard to read/);
  put("config/site.yaml", 'accent: { light: "red;}body{display:none" }\n');
  assert.throws(readAllConfig, /must look like/);
});

test("案内のページは同じ名前のファイルで置き換わり、片方の言語だけでも古い初期値を見せない", () => {
  const slugs = () => guidePages("ja").map((page) => page.slug);
  const defaults = slugs();
  assert.equal(defaults[0], "index");
  put("content/ja/50-policy.md", "# 当社のポリシー\n\n必ず相談する。\n");
  put("content/ja/60-faq.md", "");
  put("content/ja/25-patents.md", "# 特許\n\n本文\n");
  put("content/ja/100-last.md", "# 最後\n");
  const policy = guidePages("en").find((page) => page.slug === "policy");
  assert.deepEqual([policy?.title, policy?.body, policy?.language], ["当社のポリシー", "必ず相談する。", "ja"]);
  assert.deepEqual(slugs(), defaults.filter((slug) => slug !== "faq").toSpliced(defaults.indexOf("contribute") + 1, 0, "patents").concat("last"));
});

test("初期の案内は、日英で同じページがそろっている", () => {
  assert.deepEqual(guidePages("ja").map((page) => page.slug), guidePages("en").map((page) => page.slug));
  assert.ok(guidePages("en").every((page) => page.language === "en" && page.body.length > 0));
});

test("APP_BASE_URL は、ポートや日本語のホスト名を許し、末尾のスラッシュやパスを断る", () => {
  const before = process.env.APP_BASE_URL;
  try {
    for (const good of ["https://ospo.example.com", "https://ospo.example.com:443", "http://localhost:3000", "https://例え.jp", "https://OSPO.example.com"]) {
      process.env.APP_BASE_URL = good;
      assert.doesNotThrow(readAllConfig, good);
    }
    for (const bad of ["https://ospo.example.com/", "https://ospo.example.com/portal", "https://a@ospo.example.com", "https://ospo.example.com?x", "ospo.example.com", "ftp://ospo.example.com"]) {
      process.env.APP_BASE_URL = bad;
      assert.throws(readAllConfig, /APP_BASE_URL must be/, bad);
    }
  } finally {
    if (before === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = before;
  }
});

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { loadAuthFile, loadInquiryCategories, loadPluginsFile } from "../src/server/config";
import { readAllConfig } from "../src/server/config-check";
import { loadFeatureFlags } from "../src/server/features";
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
  const before = { auth: loadAuthFile(), flags: loadFeatureFlags(), categories: loadInquiryCategories() };
  put("config/auth.yaml", "provider: oidc\noidc:\n  issuer: https://idp.example.com\n  allowedDomains: [example.com]\n");
  put("config/plugins.yaml", "features:\n  blog: false\n");
  put("config/inquiry-categories.yaml", "categories:\n  - { id: other, label: { ja: その他, en: Other } }\n");
  readAllConfig();
  assert.deepEqual(loadAuthFile(), { provider: "oidc", oidc: { ...before.auth.oidc, issuer: "https://idp.example.com", allowedDomains: ["example.com"] } });
  assert.deepEqual(loadFeatureFlags(), { ...before.flags, blog: false });
  assert.equal(loadPluginsFile().notifier, "log");
  assert.deepEqual(loadInquiryCategories().map((item) => item.id), ["other"]);
  assert.ok(before.categories.length > 1);
});

test("読まれないファイルと、画面で変える設定のファイルは、起動の前にエラーになる", () => {
  for (const [file, message] of [
    ["config/auth.yml", /auth\.yml: the app does not read/],
    ["config/roles.yaml", /roles\.yaml: change these values on the settings page/],
    ["config/settings.yaml", /settings\.yaml: change these values/],
    ["config/site.yaml", /site\.yaml: the file must hold keys/],
    ["config/plugins.yaml", /plugins\.yaml: .*must hold keys and values/],
  ] as const) {
    org = mkdtempSync(path.join(tmpdir(), "ospo-org-"));
    process.env.OSPO_ORG_DIR = org;
    put(file, file.endsWith("site.yaml") ? "- a\n" : file.endsWith("plugins.yaml") ? "features: off\n" : "a: 1\n");
    assert.throws(readAllConfig, message);
  }
});

test("設定の値の書き間違いは、起動の前にエラーになる", () => {
  for (const [file, text, message] of [
    ["auth", "provider: oicd", /auth\.yaml: provider must be oidc or dev/],
    ["auth", 'oidc: { allowedDomains: ["@example.com"] }', /auth\.yaml: allowedDomains/],
    ["plugins", "notifier: smtpp", /plugins\.yaml: .*smtpp/],
    ["plugins", "archive: azure_blob", /plugins\.yaml: .*azure_blob/],
  ] as const) {
    org = mkdtempSync(path.join(tmpdir(), "ospo-org-"));
    process.env.OSPO_ORG_DIR = org;
    put(`config/${file}.yaml`, text);
    assert.throws(readAllConfig, message);
  }
});

test("この版にないキーは警告だけにして、起動を止めない", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  put("config/plugins.yaml", "features:\n  retired: true\n");
  readAllConfig();
  assert.match(String(warn.mock.calls[0]?.arguments[0]), /features\.retired is not a setting/);
});

test("名前と色を変えられ、読みにくい色は理由を示して拒む", () => {
  assert.equal(accentCss(loadSite()), "");
  put("config/site.yaml", 'name: { ja: 例社 OSPO, en: Example OSPO }\naccent: { light: "#7a1fa2", dark: "#ffb300" }\n');
  assert.equal(loadSite().name.ja, "例社 OSPO");
  assert.equal(loadSite().tagline.en, "Open source office");
  const css = accentCss(loadSite());
  assert.match(css, /html:root\{--accent:#7a1fa2;.*--on-accent:#ffffff;\}/);
  assert.match(css, /data-theme="dark"\]\{--accent:#ffb300;[^}]*--on-accent:#161618;/);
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
  const policy = guidePages("en").find((page) => page.slug === "policy");
  assert.deepEqual([policy?.title, policy?.body, policy?.language], ["当社のポリシー", "必ず相談する。", "ja"]);
  assert.deepEqual(slugs(), defaults.filter((slug) => slug !== "faq").toSpliced(defaults.indexOf("contribute") + 1, 0, "patents"));
});

test("初期の案内は、日英で同じページがそろっている", () => {
  assert.deepEqual(guidePages("ja").map((page) => page.slug), guidePages("en").map((page) => page.slug));
  assert.ok(guidePages("en").every((page) => page.language === "en" && page.body.length > 0));
});

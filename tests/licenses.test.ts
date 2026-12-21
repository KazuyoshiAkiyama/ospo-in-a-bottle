// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import notices from "../src/generated/third-party-notices.json";

const boilerplate = [
  "shall mean",
  "above copyright notice",
  "jurisdictions that recognize copyright",
  "copyright owner or entity",
  "copyright notice and this permission",
];

function checkedLicense(license: string): boolean {
  return /(^|[^A-Z])(MIT|BSD|ISC|APACHE)/i.test(license);
}

test("ライセンス生成物は本体の著作権と依存一覧を持つ", () => {
  assert.equal(notices.copyright, "Copyright 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>");
  assert.equal(notices.codeLicense, "Apache-2.0");
  assert.equal(notices.docsLicense, "CC-BY-4.0");
  assert.equal(Array.isArray(notices.packages), true);
  assert.equal(notices.packages.length > 0, true);
  assert.equal(notices.packages.some((item) => item.name === "next"), true);
  assert.equal(notices.packages.some((item) => item.name === "react"), true);
  assert.equal(notices.packages.some((item) => item.name === "nodemailer"), true);
  const page = readFileSync("app/licenses/page.tsx", "utf8");
  assert.equal(page.includes("requireActor"), false);
  assert.equal(page.includes("getOptionalActor"), true);
  const login = readFileSync("app/login/page.tsx", "utf8");
  assert.equal(login.includes("/licenses"), true);
});

test("導入済みの MIT BSD ISC Apache は著作権が空でなく、条文を誤抽出しない", () => {
  const missingInstall = notices.packages.filter((item) => !existsSync(`node_modules/${item.name}/package.json`));
  assert.deepEqual(missingInstall.map((item) => item.name), []);
  assert.equal(notices.packages.some((item) => item.name.startsWith("@esbuild/darwin")), false);
  assert.equal(notices.packages.some((item) => item.name.startsWith("@esbuild/win32")), false);
  const checked = notices.packages.filter((item) => checkedLicense(item.license));
  assert.equal(checked.length > 0, true);
  const empty = checked.filter((item) => !item.copyright.trim());
  assert.deepEqual(empty.map((item) => `${item.name}@${item.version}`), []);
  const wrong = checked.filter((item) => boilerplate.some((phrase) => item.copyright.toLowerCase().includes(phrase)));
  assert.deepEqual(wrong.map((item) => `${item.name}: ${item.copyright}`), []);
  const mit = notices.packages.filter((item) => item.license === "MIT");
  assert.equal(mit.every((item) => item.licenseText.trim().length > 0), true);
  const buffers = notices.packages.find((item) => item.name === "buffers");
  assert.equal(buffers?.version, "0.1.1");
  assert.equal(buffers?.copyright.includes("James Halliday"), true);
});

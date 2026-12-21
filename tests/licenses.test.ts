// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import notices from "../src/generated/third-party-notices.json";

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

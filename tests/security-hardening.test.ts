// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { validateSettings, loadSettingsFile } from "../src/server/config";
import { AppError } from "../src/server/errors";
import { assertSameOrigin } from "../src/server/http";
import { devLoginPassword } from "../src/server/passwords";
import { safeHttpUrl } from "../src/shared/safe-url";

test("案内URLは http と https だけを許可する", () => {
  assert.equal(safeHttpUrl("https://example.com/guide"), "https://example.com/guide");
  assert.equal(safeHttpUrl("http://example.com/guide"), "http://example.com/guide");
  assert.equal(safeHttpUrl("javascript:alert(1)"), null);
  assert.equal(safeHttpUrl("data:text/html,hi"), null);
  const settings = loadSettingsFile();
  assert.throws(
    () => validateSettings({ ...settings, education: { ...settings.education, guideUrl: "javascript:alert(1)" } }),
    (error: unknown) => error instanceof AppError && error.status === 400,
  );
  validateSettings({ ...settings, education: { ...settings.education, guideUrl: "https://example.com/ospo-basic" } });
});

test("デモ用パスワードは環境変数があるときだけ使う", () => {
  const previous = process.env.DEV_LOGIN_PASSWORD;
  delete process.env.DEV_LOGIN_PASSWORD;
  assert.equal(devLoginPassword(), "");
  process.env.DEV_LOGIN_PASSWORD = "local-only-password";
  assert.equal(devLoginPassword(), "local-only-password");
  if (previous === undefined) delete process.env.DEV_LOGIN_PASSWORD;
  else process.env.DEV_LOGIN_PASSWORD = previous;
});

test("状態変更の要求は取得元が一致しないと拒否する", () => {
  const base = "http://127.0.0.1:3000/api/settings";
  const missing = assertSameOrigin(new Request(base, { method: "PATCH" }));
  assert.equal(missing?.status, 403);
  const foreign = assertSameOrigin(
    new Request(base, { method: "POST", headers: { origin: "https://evil.example" } }),
  );
  assert.equal(foreign?.status, 403);
  const matched = assertSameOrigin(
    new Request(base, { method: "PATCH", headers: { origin: "http://127.0.0.1:3000" } }),
  );
  assert.equal(matched, null);
  const referer = assertSameOrigin(
    new Request(base, { method: "DELETE", headers: { referer: "http://127.0.0.1:3000/settings" } }),
  );
  assert.equal(referer, null);
  const cross = assertSameOrigin(
    new Request(base, { method: "POST", headers: { "sec-fetch-site": "cross-site", origin: "http://127.0.0.1:3000" } }),
  );
  assert.equal(cross?.status, 403);
  const browser = assertSameOrigin(
    new Request(base, {
      method: "POST",
      headers: { "sec-fetch-site": "same-origin", origin: "https://ospo-portal.apps.grok.bot" },
    }),
  );
  assert.equal(browser, null);
  const read = assertSameOrigin(new Request(base, { method: "GET" }));
  assert.equal(read, null);
});

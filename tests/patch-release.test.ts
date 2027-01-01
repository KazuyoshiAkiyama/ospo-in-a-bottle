// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { parse } from "yaml";
import { fixedBetween } from "../scripts/image-scan.mjs";
import { nextPatch, withPatch } from "../scripts/patch-release.mjs";

const finding = (id: string, name: string, version = "1.0.0") => ({ id, name, version, severity: "HIGH", fixed: "1.0.1" });
const notVerified = "### Not verified\n\nNobody has signed in with a real account.";
const released = `## 0.1.0 (2026-12-31)\n\nFirst.\n\n${notVerified}\n\n### Added\n\n- One\n`;
const change = {
  version: "0.1.1", date: "2027-01-10", base: "v0.1.0", fixed: [finding("CVE-1", "@types/a")], updates: [{ name: "a", from: "1.0.0", to: "1.0.1" }], commits: ["Fix `this`"],
  scan: { image: "sha256:abc", version: "of main", scanned: "2027-01-10T00:00:00Z", trivy: "0.77.0", database: "2027-01-09T00:00:00Z", findings: [] },
};

test("自動のパッチ版の変更履歴に、直した脆弱性、依存関係、ほかの変更、検査、未確認の範囲が載る", () => {
  const text = withPatch(`# Changelog\n\n${released}`, change);
  const section = text.slice(text.indexOf("## 0.1.1 (2027-01-10)"), text.indexOf("## 0.1.0 "));
  for (const part of [notVerified, "| HIGH | CVE-1 | `@types/a` | 1.0.0 |", "- `a`: 1.0.0 to 1.0.1", "- `Fix 'this'`", "0 findings"]) assert.ok(section.includes(part), part);
  assert.ok(text.endsWith(released));
});

test("人が書きかけた節は、内容を残して日付を入れ、パッチ版でなければ止める", () => {
  const draft = (version: string, body: string) => `# Changelog\n\n## ${version} (not released)\n\n${body}\n\n${released}`;
  const text = withPatch(draft("0.1.1", "### Fixed\n\n- By hand"), change);
  assert.doesNotMatch(text, /not released/);
  assert.match(text, /## 0\.1\.1 \(2027-01-10\)[\s\S]*Not verified[\s\S]*- By hand[\s\S]*## 0\.1\.0 /);
  assert.throws(() => withPatch(draft("0.2.0", ""), change), /by hand/);
  assert.throws(() => withPatch(draft("0.1.1", "### Before you update\n\n1. Stop"), change), /by hand/);
  assert.throws(() => withPatch(`# Changelog\n\n${released}`, { ...change, version: "0.1.0" }), /already/);
  const rejected = `# Changelog\n\n## 0.2.0 (2027-01-05)\n\n### Before you update\n\n1. Stop\n\n${released}`;
  assert.throws(() => withPatch(rejected, { ...change, version: "0.2.1" }), /0\.2\.0 have steps/);
  const other = withPatch(draft("0.1.1", "### Not verified\n\nWindows.\n\n### Fixed\n\n- By hand"), change);
  assert.match(other, /### Not verified\n\nNobody has signed in with a real account\.\n\nWindows\.\n\n### Fixed\n\n- By hand/);
});

test("次の版は3番目の数字だけを上げ、直った脆弱性は main に残らないものだけを数える", () => {
  assert.equal(nextPatch("v0.1.9"), "0.1.10");
  const published = [finding("CVE-1", "a"), finding("CVE-2", "a")];
  assert.deepEqual(fixedBetween(published, [finding("CVE-2", "a", "1.0.1")]).map(({ id }: { id: string }) => id), ["CVE-1"]);
});

test("イメージを書き込めるジョブは、release 環境の承認を必ず待つ", () => {
  const writers = readdirSync(".github/workflows").flatMap((file) => {
    const { permissions, jobs } = parse(readFileSync(`.github/workflows/${file}`, "utf8"));
    assert.equal(typeof permissions, "object", `${file} sets its permissions`);
    assert.equal(permissions.packages, undefined, file);
    return Object.entries<{ permissions?: { packages?: string } | string; environment?: string; needs?: string[] }>(jobs)
      .filter(([, job]) => typeof job.permissions === "string" || job.permissions?.packages === "write")
      .map(([name, job]) => ({ file, name, environment: job.environment, gated: job.needs?.includes("gate") }));
  });
  assert.deepEqual(writers, [{ file: "release.yml", name: "publish", environment: "release", gated: true }]);
});

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parse } from "yaml";
import defaultRoles from "../src/generated/default-roles.json";
import { loadRolesFile, parseRoles } from "../src/server/config";
import { BUILTIN_ROLES, CAPABILITIES } from "../src/shared/capabilities";

type RawRoles = { baseline: string[]; roles: { id: string; label: { ja: string; en: string }; capabilities: string[] }[] };

function rawRoles(): RawRoles {
  return parse(readFileSync("config/roles.yaml", "utf8")) as RawRoles;
}

test("カタログの権限は重複せず、日本語と英語の名前がある", () => {
  assert.equal(new Set(CAPABILITIES.map((item) => item.id)).size, CAPABILITIES.length);
  assert.equal(CAPABILITIES.every((item) => item.label.ja.trim() !== "" && item.label.en.trim() !== ""), true);
});

test("管理者は全権限を明示的に持ち、静的デモの既定値は roles.yaml と一致する", () => {
  const defaults = loadRolesFile();
  const admin = defaults.roles.find((role) => role.id === "admin");
  assert.deepEqual([...(admin?.capabilities ?? [])].sort(), CAPABILITIES.map((item) => item.id).sort());
  assert.deepEqual(defaultRoles, defaults);
});

test("roles.yaml の未知・重複の権限、足りない標準ロール、空の表示名はエラーになる", () => {
  const broken: ((raw: RawRoles) => void)[] = [
    (raw) => raw.baseline.push("application.unknown"),
    (raw) => raw.baseline.push(raw.baseline[0]),
    (raw) => raw.roles[1].capabilities.push("*"),
    (raw) => raw.roles[1].capabilities.push(raw.roles[1].capabilities[0]),
    (raw) => (raw.roles[0].label.en = " "),
    (raw) => raw.roles.push({ ...raw.roles[0] }),
    (raw) => delete (raw as Partial<RawRoles>).baseline,
    ...BUILTIN_ROLES.map((id) => (raw: RawRoles) => (raw.roles = raw.roles.filter((role) => role.id !== id))),
  ];
  assert.doesNotThrow(() => parseRoles(rawRoles()));
  for (const change of broken) {
    const raw = rawRoles();
    change(raw);
    assert.throws(() => parseRoles(raw), String(change));
  }
});

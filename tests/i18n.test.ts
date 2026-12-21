// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadForm, loadWorkflow } from "../src/server/config";
import { parseLocale } from "../src/shared/locale";
import { messages, statusLabel, translateError, translateFieldErrors, warningText } from "../src/shared/messages";
import { textOf } from "../src/shared/text";

test("言語は en だけ英語で、それ以外は日本語", () => {
  assert.equal(parseLocale("en"), "en");
  assert.equal(parseLocale("ja"), "ja");
  assert.equal(parseLocale("fr"), "ja");
  assert.equal(parseLocale(undefined), "ja");
});

test("表示文言は文字列でも ja/en のマップでも読める", () => {
  assert.equal(textOf("公開申請", "en"), "公開申請");
  assert.equal(textOf({ ja: "公開申請", en: "Publication request" }, "en"), "Publication request");
  assert.equal(textOf({ ja: "公開申請", en: "Publication request" }, "ja"), "公開申請");
  assert.equal(textOf({ ja: "公開申請" }, "en"), "公開申請");
  assert.equal(textOf({ en: "Publication request" }, "ja"), "Publication request");
  assert.equal(textOf(undefined, "ja", "fallback"), "fallback");
});

test("設定ファイルの申請種別名とフォームラベルは ja/en マップ", () => {
  const workflow = loadWorkflow("publication");
  assert.equal(textOf(workflow.label, "ja"), "公開申請");
  assert.equal(textOf(workflow.label, "en"), "Publication request");
  const form = loadForm(workflow.form);
  assert.equal(textOf(form.ui.fields.title?.label, "ja"), "件名");
  assert.equal(textOf(form.ui.fields.title?.label, "en"), "Title");
  const contribution = loadForm("contribution.json");
  const option = contribution.ui.fields.contributionType?.options?.[0];
  assert.ok(option);
  assert.equal(typeof option.label === "string" || typeof option.label === "object", true);
  assert.notEqual(textOf(option.label, "en"), "");
  assert.notEqual(textOf(option.label, "ja"), "");
});

test("画面の辞書と状態名は日本語と英語で切り替わる", () => {
  assert.equal(messages("ja").navHome, "ホーム");
  assert.equal(messages("en").navHome, "Home");
  assert.equal(statusLabel("ospo_review", "ja"), "OSPO審査中");
  assert.equal(statusLabel("ospo_review", "en"), "OSPO review");
  assert.equal(translateError("ログインできませんでした", "en"), "Could not sign in");
  assert.equal(translateError("ログインできませんでした", "ja"), "ログインできませんでした");
  assert.equal(warningText(undefined as unknown as string, "en"), "");
  assert.equal(translateFieldErrors({ title: 1 as unknown as string }, { title: "Title" }, "en").title, "The request could not be completed.");
});

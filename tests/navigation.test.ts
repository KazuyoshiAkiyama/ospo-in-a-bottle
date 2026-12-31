// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { messages } from "../src/shared/messages";
import { loadRolesFile } from "../src/server/config";
import { defaultCapabilities } from "../src/shared/capabilities";
import { ALL_MODULES } from "../modules/manifests";
import { mobileTabs, navigationFor, nextReviewId, type NavCopy } from "../src/shared/navigation";

const copy: NavCopy = {
  home: "Home",
  ask: "Ask",
  requests: "Requests",
  catalog: "Pre-review",
  eventsGroup: "Events",
  events: "Events",
  inquiries: "Inquiries",
  notes: "Notices",
  administration: "Administration",
  projects: "Projects",
  qualifications: "Qualifications",
  training: "Training",
  amounts: "Amounts",
  settings: "Settings",
  apply: "Apply",
  toReview: "To review",
  contentGroup: "Read",
  blog: "Blog",
  library: "Library",
  community: "Community",
  more: "More",
  locale: "en",
};

function holding(...roles: string[]) {
  return defaultCapabilities(loadRolesFile(), roles);
}

function hrefs(roles: string[], modules = ALL_MODULES): string[] {
  return navigationFor(holding(...roles), copy, 0, modules).flatMap((group) => group.items.map((item) => item.href));
}

test("申請者と上長と法務には金額と設定を出さず、事前確認と相談は出す", () => {
  for (const role of ["developer", "manager", "legal"]) {
    const links = hrefs([role]);
    assert.equal(links.includes("/projects"), true, role);
    assert.equal(links.includes("/qualifications"), false, role);
    assert.equal(links.includes("/training"), true, role);
    assert.equal(links.includes("/events"), true, role);
    assert.equal(links.includes("/tickets"), true, role);
    assert.equal(links.includes("/contribution-notes"), false, role);
    assert.equal(links.includes("/amounts"), false, role);
    assert.equal(links.includes("/settings"), false, role);
    assert.equal(links.includes("/"), true);
    assert.equal(links.includes("/applications/new"), true);
    assert.equal(links.includes("/applications"), true);
  }
});

test("OSPO の管理には設定を含めず、管理者だけ設定を出す", () => {
  const ospo = navigationFor(holding("ospo"), copy, 0, ALL_MODULES);
  assert.equal(ospo.some((group) => group.id === "admin"), true);
  assert.equal(ospo.flatMap((group) => group.items.map((item) => item.href)).includes("/settings"), false);
  assert.equal(hrefs(["admin"]).includes("/settings"), true);
  assert.equal(hrefs(["admin"]).includes("/amounts"), true);
});

test("モバイルの下段は全員に共通で、承認権限があるときだけ承認待ちが足される", () => {
  const applicant = mobileTabs(holding("developer"), copy, 0, ALL_MODULES);
  assert.deepEqual(applicant.map((item) => item.label), ["Home", "Community", "Apply", "Requests"]);
  const off = mobileTabs(holding("developer"), copy, 0, { ...ALL_MODULES, community: false });
  assert.deepEqual(off.map((item) => item.label), ["Home", "Apply", "Requests"]);
  const approver = mobileTabs(holding("manager"), copy, 2, ALL_MODULES);
  assert.deepEqual(approver.slice(0, applicant.length), applicant);
  assert.deepEqual(approver.slice(applicant.length), [{ href: "/applications?queue=review", label: "To review", badge: 2 }]);
  assert.deepEqual(mobileTabs(holding("developer", "manager"), copy, 2, ALL_MODULES), approver);
  const chrome = readFileSync("components/app-chrome.tsx", "utf8");
  assert.equal(chrome.includes("その他"), false);
  assert.equal(chrome.includes("nav-drawer"), true);
  assert.equal(chrome.includes("aria-expanded"), true);
});

test("どのロールのメニューも申請者のメニューを順番どおりに含み、足される項目だけが違う", () => {
  const common = hrefs(["developer"]);
  const added = (role: string) => {
    const links = hrefs([role]);
    assert.deepEqual(links.filter((href) => common.includes(href)), common, role);
    return links.filter((href) => !common.includes(href));
  };
  assert.deepEqual(added("manager"), ["/applications?queue=review"]);
  assert.deepEqual(added("legal"), ["/applications?queue=review"]);
  assert.deepEqual(added("ospo"), ["/applications?queue=review", "/qualifications", "/amounts"]);
  assert.deepEqual(added("admin"), ["/applications?queue=review", "/qualifications", "/amounts", "/settings"]);
});

test("承認のあと、次の承認待ちへ進める", () => {
  const next = nextReviewId(
    [
      { id: "current", status: "manager_review" },
      { id: "draft", status: "draft" },
      { id: "later", status: "ospo_review" },
    ],
    "current",
  );
  assert.equal(next, "later");
  assert.equal(nextReviewId([{ id: "only", status: "legal_review" }], "only"), null);
});

test("新しい案内文は日本語と英語の両方にある", () => {
  assert.equal(messages("ja").taskPrompt, "何をしたいですか？");
  assert.equal(messages("en").taskPrompt, "What would you like to do?");
  assert.equal(messages("ja").reviewPrompt, "あなたの確認・承認待ち");
  assert.equal(messages("en").reviewPrompt, "Waiting for your review");
  assert.equal(messages("ja").nextPending, "次の承認待ちへ");
  assert.equal(messages("en").nextPending, "Next pending item");
  assert.equal(messages("ja").navAdministration, "管理");
  assert.equal(messages("en").navAdministration, "Administration");
  assert.equal(messages("ja").openMenu, "メニューを開く");
  assert.equal(messages("en").openMenu, "Open menu");
});

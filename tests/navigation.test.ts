import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { messages } from "../src/shared/messages";
import { isStaff, mobileTabs, navigationFor, nextReviewId, type NavCopy } from "../src/shared/navigation";

const copy: NavCopy = {
  home: "Home",
  ask: "Ask",
  requests: "Requests",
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
  history: "History",
  toReview: "To review",
  list: "List",
};

function hrefs(roles: string[]): string[] {
  return navigationFor(roles, copy).flatMap((group) => group.items.map((item) => item.href));
}

test("申請者と上長と法務には管理メニューを出さない", () => {
  for (const role of ["developer", "manager", "legal"]) {
    const links = hrefs([role]);
    assert.equal(links.includes("/projects"), false, role);
    assert.equal(links.includes("/qualifications"), false, role);
    assert.equal(links.includes("/training"), false, role);
    assert.equal(links.includes("/amounts"), false, role);
    assert.equal(links.includes("/settings"), false, role);
    assert.equal(links.includes("/"), true);
    assert.equal(links.includes("/applications/new"), true);
    assert.equal(links.includes("/applications"), true);
  }
  assert.equal(hrefs(["developer"]).includes("/events"), true);
  assert.equal(hrefs(["manager"]).includes("/events"), false);
});

test("OSPO の管理には設定を含めず、管理者だけ設定を出す", () => {
  const ospo = navigationFor(["ospo"], copy);
  assert.equal(isStaff(["ospo"]), true);
  assert.equal(ospo.some((group) => group.id === "admin"), true);
  assert.equal(ospo.flatMap((group) => group.items.map((item) => item.href)).includes("/settings"), false);
  assert.equal(hrefs(["admin"]).includes("/settings"), true);
  assert.equal(hrefs(["admin"]).includes("/amounts"), true);
});

test("モバイルの下段は役割ごとに3つで、その他は無い", () => {
  const applicant = mobileTabs(["developer"], copy);
  assert.deepEqual(applicant.map((item) => item.label), ["Home", "Apply", "History"]);
  const approver = mobileTabs(["manager"], copy, 2);
  assert.deepEqual(approver.map((item) => item.label), ["To review", "List", "Home"]);
  assert.equal(approver[0]?.badge, 2);
  const chrome = readFileSync("components/app-chrome.tsx", "utf8");
  assert.equal(chrome.includes("その他"), false);
  assert.equal(chrome.includes("nav-drawer"), true);
  assert.equal(chrome.includes("aria-expanded"), true);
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

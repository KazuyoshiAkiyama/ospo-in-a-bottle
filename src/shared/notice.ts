// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { AppType } from "./app-types";
import { urlsOf } from "./form-values";
import type { Locale } from "./locale";

export type ProjectMatch = "ok" | "no_url" | "not_listed" | "rereview" | "not_reviewed" | "individual" | "other_pull_request";

type NoticeFacts = {
  permitted: boolean;
  project: ProjectMatch;
  reviewedScope: string;
  withinScope: boolean;
  qualified: boolean;
  blanket: string[] | null;
  training: { completed: boolean; href: string } | null;
  cla: boolean;
  confidential: boolean;
  sentBackHref: string | null;
};

export type NoticeCondition = {
  key: "permission" | "project" | "scope" | "qualification" | "blanket" | "training" | "cla" | "confidential" | "returned";
  ok: boolean;
  match?: ProjectMatch;
  scope?: string;
  href?: string;
};

export type NoticeJudgment = { offered: boolean; allowed: boolean; sentBack: boolean; conditions: NoticeCondition[] };

export const NOT_OFFERED: NoticeJudgment = { offered: false, allowed: false, sentBack: false, conditions: [] };

export type RoutePreview = {
  type: AppType;
  policy: { managerRequired: boolean; legalRequired: boolean; closesByReport?: boolean; notice?: string };
  judgment: NoticeJudgment;
  blocked: { message: string; href: string } | null;
};

export function judge(facts: NoticeFacts): NoticeJudgment {
  const conditions: NoticeCondition[] = [
    { key: "project", ok: facts.project === "ok", match: facts.project, href: "/projects" },
    { key: "scope", ok: facts.withinScope, scope: facts.reviewedScope },
    { key: "qualification", ok: facts.qualified, href: "/account" },
    { key: "blanket", ok: facts.blanket !== null, scope: facts.blanket?.join(" / "), href: "/applications/new?type=blanket_contribution" },
    ...(facts.training ? [{ key: "training" as const, ok: facts.training.completed, href: facts.training.href }] : []),
    { key: "cla", ok: facts.cla },
    { key: "confidential", ok: facts.confidential },
    ...(facts.sentBackHref ? [{ key: "returned" as const, ok: false, href: facts.sentBackHref }] : []),
    ...(facts.permitted ? [] : [{ key: "permission" as const, ok: false }]),
  ];
  return { offered: true, allowed: conditions.every((item) => item.ok), sentBack: false, conditions };
}

export function repositoryKey(raw: string): string {
  const spelled = raw
    .trim()
    .replace(/^(?:git\+)?ssh:\/\/(?:[^@/]*@)?([^:/]+)(?::22)?(?=[:/])/i, "https://$1")
    .replace(/^[\w.-]+@([^:/]+):\/*/, "https://$1/")
    .replace(/^git(?:\+https?)?:\/\//i, "https://");
  const address = /^[a-z][a-z\d+.-]*:\/\//i.test(spelled) ? spelled : `https://${spelled}`;
  if (!URL.canParse(address)) return "";
  const url = new URL(address);
  if (!/^https?:$/.test(url.protocol)) return "";
  const host = url.host.replace(/\.(?=:|$)/, "").replace(/^www\./, "").replace(/:(?:80|443)$/, "");
  const parts = url.pathname.toLowerCase().split("/").filter(Boolean).map(decodedPart);
  if (parts.some((part) => part.split(/%2f|%5c/).some((piece) => piece.includes(".") && /^[.\s\p{Cc}]+$/u.test(piece)))) return "";
  const known = /^(github\.com|codeberg\.org|bitbucket\.org)$/.test(host);
  const cut = known ? 2 : parts.indexOf("-", 2);
  const names = cut < 0 ? parts : parts.slice(0, cut);
  const query = known || cut >= 0 ? "" : (url.search + (/^#[!/]/.test(url.hash) ? url.hash : "")).toLowerCase();
  return [host, ...names.map((name) => name.replace(/\.git$/, ""))].join("/") + query;
}

/** An encoded slash or backslash stays encoded, because it does not separate the parts of a path. */
function decodedPart(part: string): string {
  try {
    return decodeURIComponent(part).toLowerCase().replaceAll("/", "%2f").replaceAll("\\", "%5c");
  } catch {
    return part;
  }
}

function covers(base: string, url: string): boolean {
  const target = repositoryKey(url);
  return base !== "" && (target === base || target.startsWith(`${base}/`));
}

const ORGANIZATION = /^(?:github\.com|codeberg\.org|bitbucket\.org)\/[^/]+$/;

export function nearestProjects<T>(projects: T[], urlOf: (project: T) => string, url: string): T[] {
  const target = repositoryKey(url);
  if (!target) return [];
  const keyed = projects.map((project) => ({ project, key: repositoryKey(urlOf(project)) })).filter(({ key }) => key === target || (ORGANIZATION.test(key) && target.startsWith(`${key}/`)));
  const nearest = Math.max(...keyed.map(({ key }) => key.length));
  return keyed.filter(({ key }) => key.length === nearest).map(({ project }) => project);
}

export function urlWithin(registered: string, url: string): boolean {
  return nearestProjects([registered], (item) => item, url).length > 0;
}

export function registrable(url: string): boolean {
  const key = repositoryKey(url);
  return key.includes("/") && !/^github\.com\/(orgs|users)\//.test(key);
}

/** A registration must not replace these decisions. The OSPO changes them on the project screen. */
export function registrationBlocked(project: { tier: string; status: string }): boolean {
  return project.status === "excluded" || project.tier === "individual" || project.tier === "prohibited";
}

export function agreementPolicy<P extends { legalRequired: boolean }>(type: AppType, policy: P, data: Record<string, unknown>): P {
  return type === "community_membership" ? { ...policy, legalRequired: data.companyAgreement !== "no" } : policy;
}

export function coversUrl(repository: string, url: string): boolean {
  return covers(repositoryKey(repository), url);
}

/** Wider than coversUrl: added query text must not hide a prohibited project. */
export function reachesUrl(repository: string, url: string): boolean {
  return coversUrl(repository, url) || coversUrl(repository, url.replace(/[?#].*$/s, ""));
}

/** People type other words around an address, and a saved address can be very long. */
export function mentionsUrl(repository: string, texts: unknown[]): boolean {
  const base = repositoryKey(repository);
  return texts.some((raw) => {
    if (typeof raw !== "string") return false;
    const text = raw.slice(0, 1000);
    return [text, ...text.split(/[\s（）、。]+/)].some((part) => covers(base, part) || covers(base, part.replace(/[?#].*$/s, "")));
  });
}

const TEXT = {
  ja: {
    project: "事前承認されたプロジェクト",
    scope: "承認された範囲内の変更",
    qualification: "有効な貢献者資格",
    blanket: "このプロジェクトの有効な包括承認",
    training: "必須の研修",
    cla: "CLA・DCO の確認",
    confidential: "社外秘の情報を含まないことの確認",
    returned: "同じリポジトリに、差し戻しの続いている申請がないこと",
    permission: "申請者本人による提出と、届け出の権限",
    match: {
      ok: "",
      no_url: "上流リポジトリの URL を入力すると確かめられます。",
      not_listed: "このリポジトリは、まだ登録されていません。",
      rereview: "このプロジェクトは再審査が必要です。",
      not_reviewed: "このプロジェクトは審査が終わっていません。",
      individual: "このプロジェクトは、貢献ごとに承認が必要です。",
      other_pull_request: "PR・Issue の URL が、上流リポジトリの URL と違います。",
    },
    lack: {
      scope: "範囲内なら、フォームの「承認された範囲内の変更である」にチェックしてください。",
      qualification: "アカウントの画面から資格を申請できます。",
      blanket: "包括承認がないか、1年の期限が切れています。承認を受けると、次から届け出で済みます。",
      training: "受講すると満たせます。",
      cla: "確認したら、フォームでチェックしてください。",
      confidential: "確認したら、フォームでチェックしてください。",
      returned: "差し戻された申請の審査が終わるまで、このリポジトリへの新しい申請は承認へ進みます。",
      permission: "この条件は OSPO に確認してください。",
    },
    open: { project: "プロジェクトを見る", qualification: "資格を申請する", blanket: "包括申請をする", training: "研修を見る", returned: "差し戻された申請を見る" },
    met: "満たしている",
    unmet: "不足",
    scopeNote: (text: string) => `範囲: ${text}`,
    title: "承認の要否",
    allowed: "承認は要りません。申請すると、届け出としてすぐに成立します。",
    needed: "承認が必要です。",
    canSimplify: "次の条件がすべてそろうと、承認なしで成立します。いまのままでも申請できます。",
    sentBack: "差し戻された申請、OSPO が通常の申請に切り替えた申請、またはその更新です。条件がそろっても承認へ進みます。",
    blocked: "いまは申請できません。",
    fixBlock: "先に必要な手続きを開く",
    target: "対象のプロジェクト",
    notRegistered: "表示できる登録済みのプロジェクトはありません。",
    always: {
      project_registration: "貢献してよいプロジェクトかを、必ず人が確かめます。",
      blanket_contribution: "この人とプロジェクトの組み合わせを、必ず人が確かめます。1年ごとの更新も同じです。",
      community_membership: "会費、契約、立場を、必ず人が確かめます。",
    } as Partial<Record<AppType, string>>,
    grantUntil: (day: string) => `包括承認の期限: ${day}`,
    grantEnded: (day: string) => `包括承認は ${day} に期限が切れました。貢献は都度承認に戻っています。再申請して更新してください。`,
    checking: "確かめています…",
    failed: "承認の要否を確かめられませんでした。このまま申請できます。",
    filed: "届け出として成立",
    filedBody: "次の条件を満たしたため、承認なしで成立しました。",
    spotCheck: "抜き取り確認の対象",
    event: "イベント",
    chooseEvent: "イベントを選んでください",
    noEvents: "申請できるイベントがありません。",
    earlier: "以前の届け出を見る",
    earlierTitle: "以前の届け出",
    earlierBody: "申請とは別に記録していたころの届け出です。新しい届け出は、申請一覧にあります。",
    sendBackNote: "この届け出を見直してもらうときは、理由を書いて差し戻します。再提出すると通常の承認へ進みます。",
  },
  en: {
    project: "A pre-approved project",
    scope: "A change within the approved scope",
    qualification: "A valid contributor qualification",
    blanket: "A valid blanket approval for this project",
    training: "Required training",
    cla: "The CLA or DCO is checked",
    confidential: "No confidential information is confirmed",
    returned: "No open request for this repository that was sent back",
    permission: "Submitted by the applicant, who may file notices",
    match: {
      ok: "",
      no_url: "Enter the upstream repository URL to check this.",
      not_listed: "This repository is not registered yet.",
      rereview: "This project needs another review.",
      not_reviewed: "The review of this project is not finished.",
      individual: "This project needs approval for each contribution.",
      other_pull_request: "The PR or issue URL is not in the upstream repository.",
    },
    lack: {
      scope: "If the change is within the scope, select “The change is within the approved scope” in the form.",
      qualification: "You can apply for a qualification on the account screen.",
      blanket: "You have no blanket approval, or its one year has ended. After you get one, a notice is enough.",
      training: "Take the training to meet this condition.",
      cla: "After you check it, select the box in the form.",
      confidential: "After you check it, select the box in the form.",
      returned: "Until the review of the request that was sent back ends, new requests for this repository go to approval.",
      permission: "Ask the OSPO about this condition.",
    },
    open: { project: "See projects", qualification: "Apply for a qualification", blanket: "Request a blanket approval", training: "See training", returned: "See the request that was sent back" },
    met: "Met",
    unmet: "Missing",
    scopeNote: (text: string) => `Scope: ${text}`,
    title: "Is approval needed?",
    allowed: "No approval is needed. When you submit, the request is complete at once as a notice.",
    needed: "Approval is needed.",
    canSimplify: "The request completes without approval when all of these conditions are met. You can also submit it as it is.",
    sentBack: "This request was sent back, the OSPO changed it to a full request, or it renews such a request. It goes to approval even when the conditions are met.",
    blocked: "You cannot submit this request now.",
    fixBlock: "Open what you need to do first",
    target: "Project",
    notRegistered: "No registered project that you can see.",
    always: {
      project_registration: "A person always checks that the project is suitable for contributions.",
      blanket_contribution: "A person always checks the applicant together with the project, also for the yearly renewal.",
      community_membership: "A person always checks the fee, the contract, and the role.",
    } as Partial<Record<AppType, string>>,
    grantUntil: (day: string) => `The blanket approval is valid until ${day}`,
    grantEnded: (day: string) => `The blanket approval ended on ${day}. Contributions need approval each time again. Renew this request.`,
    checking: "Checking…",
    failed: "The check did not work. You can still submit the request.",
    filed: "Completed as a notice",
    filedBody: "These conditions were met, so no approval was needed.",
    spotCheck: "Selected for a spot check",
    event: "Event",
    chooseEvent: "Select an event",
    noEvents: "There are no events that you can request.",
    earlier: "See earlier notices",
    earlierTitle: "Earlier notices",
    earlierBody: "These notices were recorded separately from requests. New notices are in the request list.",
    sendBackNote: "To have this notice reviewed again, write a reason and send it back. After that, it goes through the normal approval.",
  },
};
TEXT satisfies Record<Locale, unknown>;

export function noticeText(locale: Locale) {
  return TEXT[locale];
}

export function hasLongAddress(data: Record<string, unknown>): boolean {
  return ["repositoryUrl", "pullRequestUrl", "communityUrl"].flatMap((key) => urlsOf(data, key)).some((url) => url.length > 2000);
}

/** A request passes only when every one of its repositories passes. */
export function matchAll(urls: string[], pullRequests: string[], matchOne: (url: string) => { project: ProjectMatch; reviewedScope: string }): { project: ProjectMatch; reviewedScope: string } {
  const matches = urls.map(matchOne);
  const reviewedScope = [...new Set(matches.map((item) => item.reviewedScope).filter(Boolean))].join(" / ");
  const failed = matches.find((item) => item.project !== "ok");
  if (failed || matches.length === 0) return { project: failed?.project ?? "no_url", reviewedScope };
  return { project: pullRequests.every((item) => urls.some((url) => coversUrl(url, item))) ? "ok" : "other_pull_request", reviewedScope };
}

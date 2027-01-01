// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { isEventType } from "@/src/shared/app-types";
import { agreementPolicy, nearestProjects, registrable, registrationBlocked, urlWithin, coversUrl, hasLongAddress, judge, mentionsUrl, NOT_OFFERED, reachesUrl, repositoryKey, type NoticeJudgment, type ProjectMatch, type RoutePreview } from "@/src/shared/notice";
import type { DemoApplication, DemoProject, DemoState } from "./seed";
import { appHref } from "./store";
import { demoTrained } from "./training";

type Applicant = { id: string; capabilities: ReadonlySet<string> };
type Data = Record<string, unknown>;

export function repositoryUrls(app: Pick<DemoApplication, "data">): string[] {
  return [app.data.repositoryUrl, app.data.pullRequestUrl].filter((url) => typeof url === "string");
}

function openSendBack(state: DemoState, app: { id?: string; applicantId: string }, url: string): string | null {
  const open = state.applications.find(
    (item) =>
      item.id !== app.id &&
      item.applicantId === app.applicantId &&
      item.type === "contribution" &&
      ["returned", "manager_review", "ospo_review", "legal_review"].includes(item.status) &&
      item.history.some((entry) => entry.action === "send_back") &&
      mentionsUrl(url, [...(item.sentBackUrls ?? []), ...repositoryUrls(item)]),
  );
  return open ? appHref(open.id) : null;
}

export function demoPolicy(state: DemoState, type: DemoApplication["type"]): DemoApplication["policy"] {
  return { managerRequired: state.settings.managerApproval, legalRequired: type === "publication" && state.settings.legalPublication, ...(isEventType(type) ? { closesByReport: true } : {}) };
}

export function projectAt(state: DemoState, url: string): DemoProject | undefined {
  return nearestProjects(state.projects.filter((item) => item.effectiveStatus !== "candidate"), (item) => item.repoUrl, url)[0] ?? nearestProjects(state.projects, (item) => item.repoUrl, url)[0];
}

const openForContributions = (item: DemoProject | undefined) => item?.effectiveStatus === "approved" && (item.tier === "preapproved" || item.tier === "conditional");

function blanketScopes(state: DemoState, applicantId: string, url: string): string[] | null {
  const open = state.projects.filter((item) => item === projectAt(state, url) || (openForContributions(item) && urlWithin(item.repoUrl, url))).map((item) => item.id);
  const scopes = state.applications
    .filter((item) => item.type === "blanket_contribution" && item.status === "completed" && item.applicantId === applicantId && urlWithin(String(item.data.repositoryUrl ?? ""), url) && open.includes(item.policy.grant?.projectId ?? "") && String(item.policy.grant?.expiresOn) >= today())
    .map((item) => String(item.data.scope ?? ""));
  return scopes.length > 0 ? scopes : null;
}

const tokyoDay = (time: number) => new Date(time + 9 * 3_600_000).toISOString().slice(0, 10);
export const today = () => tokyoDay(Date.now());
const qualified = (state: DemoState, userId: string) => state.qualifications.some((item) => item.userId === userId && item.effectiveStatus === "qualified");

export function permitProblem(state: DemoState, type: DemoApplication["type"], applicantId: string, data: Data): { message: string; href: string } | null {
  const url = String(data.repositoryUrl ?? "").trim();
  if (type === "project_registration" && !registrable(url)) return { message: "リポジトリ、または組織のURLを入力してください", href: "" };
  if (type === "community_membership") {
    if (!/^https?:\/\/[^/]+/.test(String(data.communityUrl ?? "").trim())) return { message: "コミュニティのURLを入力してください", href: "" };
    return String(data.endsOn) < String(data.startsOn) ? { message: "会員期間の終了日は、開始日より後にしてください", href: "" } : null;
  }
  const closed = state.projects.find((item) => item.tier === "prohibited" && reachesUrl(item.repoUrl, url));
  if (type !== "project_registration" && type !== "blanket_contribution") return null;
  if (closed) return { message: closed.prohibitionReason || "このプロジェクトへの貢献は禁止されています。", href: "" };
  if (type === "project_registration") {
    const decided = state.projects.some((item) => repositoryKey(item.repoUrl) === repositoryKey(url) && item.effectiveStatus !== "candidate" && registrationBlocked({ tier: item.tier, status: item.effectiveStatus }));
    return decided ? { message: "このプロジェクトは、OSPOがすでに判断しています。変更は OSPO に相談してください", href: "/projects" } : null;
  }
  if (!openForContributions(projectAt(state, url))) return { message: "登録と承認が済んだプロジェクトだけ申請できます。先に参加プロジェクトの登録を申請してください", href: "/applications/new?type=project_registration" };
  return qualified(state, applicantId) ? null : { message: "包括申請には、有効な貢献者資格が必要です", href: "/account" };
}

export function withPermit(state: DemoState, app: DemoApplication): DemoState {
  if (app.status !== "completed") return state;
  const url = String(app.data.repositoryUrl ?? "");
  const nextYear = new Date();
  nextYear.setFullYear(nextYear.getFullYear() + 1);
  const expiresOn = tokyoDay(nextYear.getTime() - 86_400_000);
  if (app.type === "blanket_contribution") {
    const grant = { projectId: projectAt(state, url)?.id ?? "", expiresOn };
    return { ...state, applications: state.applications.map((item) => (item.id === app.id ? { ...item, policy: { ...item.policy, grant } } : item)) };
  }
  if (app.type !== "project_registration") return state;
  const known = state.projects.find((item) => repositoryKey(item.repoUrl) === repositoryKey(url));
  const conditions = String(app.data.scope ?? "").trim() || (known && known.effectiveStatus !== "candidate" ? known.conditions : "");
  const project: DemoProject = {
    license: String(app.data.license ?? ""),
    scorecard: "—",
    lastActivityDays: 0,
    vulnerabilities: 0,
    warnings: [],
    ...known,
    id: known?.id ?? `proj-${app.id}`,
    name: String(app.data.projectName ?? ""),
    repoUrl: url,
    tier: conditions ? "conditional" : "preapproved",
    effectiveStatus: "approved",
    expiresOn,
    conditions,
    prohibitionReason: "",
    rereviewReason: "",
  };
  return { ...state, projects: [project, ...state.projects.filter((item) => item !== known)] };
}

function matchProject(state: DemoState, url: string, pullRequest: string): { project: ProjectMatch; reviewedScope: string } {
  if (!repositoryKey(url)) return { project: "no_url", reviewedScope: "" };
  const found = projectAt(state, url);
  if (!found) return { project: "not_listed", reviewedScope: "" };
  const at = (project: ProjectMatch) => ({ project, reviewedScope: found.conditions });
  if (found.effectiveStatus === "rereview") return at("rereview");
  if (found.effectiveStatus !== "approved") return at("not_reviewed");
  if (found.tier !== "preapproved" && found.tier !== "conditional") return at("individual");
  return at(!pullRequest || coversUrl(url, pullRequest) ? "ok" : "other_pull_request");
}

export function demoJudgment(state: DemoState, actor: Applicant, app: Pick<DemoApplication, "type" | "status" | "applicantId"> & { id?: string }, data: Data): NoticeJudgment {
  if (app.type !== "contribution" || !state.settings.fastRouteEnabled) return NOT_OFFERED;
  if (app.status === "returned") return { ...NOT_OFFERED, sentBack: true };
  return judge({
    permitted: actor.id === app.applicantId && actor.capabilities.has("note.create"),
    ...matchProject(state, String(data.repositoryUrl ?? ""), String(data.pullRequestUrl ?? "")),
    withinScope: data.withinScope === true,
    qualified: qualified(state, app.applicantId),
    blanket: blanketScopes(state, app.applicantId, String(data.repositoryUrl ?? "")),
    training: state.courses.some((course) => course.required && course.status === "published") ? { completed: demoTrained(state, app.applicantId), href: "/training" } : null,
    cla: data.claDcoConfirmed === true,
    confidential: data.confidentialClear === true,
    sentBackHref: openSendBack(state, app, String(data.repositoryUrl ?? "")),
  });
}

export function demoPreview(state: DemoState, actor: Applicant, type: DemoApplication["type"], data: Data): RoutePreview {
  if (hasLongAddress(data)) return { type, policy: demoPolicy(state, type), judgment: NOT_OFFERED, blocked: { message: "URLが長すぎます", href: "" } };
  const judgment = demoJudgment(state, actor, { type, status: "draft", applicantId: actor.id }, data);
  const urls = type === "contribution" || type === "project_registration" || type === "blanket_contribution" ? [data.repositoryUrl, data.pullRequestUrl].map((url) => String(url ?? "")) : [];
  const closed = state.projects.find((item) => item.tier === "prohibited" && urls.some((url) => reachesUrl(item.repoUrl, url)));
  const problem = (type === "community_membership" ? ["communityUrl", "startsOn", "endsOn"] : ["repositoryUrl"]).every((key) => String(data[key] ?? "").trim()) ? permitProblem(state, type, actor.id, data) : null;
  return {
    type,
    policy: { ...agreementPolicy(type, demoPolicy(state, type), data), ...(judgment.allowed ? { notice: "filed" } : {}) },
    judgment,
    blocked: closed ? { message: closed.prohibitionReason || "このプロジェクトへの貢献は禁止されています。", href: "" } : problem,
  };
}

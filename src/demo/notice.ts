// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { isEventType } from "@/src/shared/app-types";
import { urlsOf, type ProjectChoice } from "@/src/shared/form-values";
import { agreementPolicy, nearestProjects, registrable, registrationBlocked, urlWithin, coversUrl, hasLongAddress, judge, mentionsUrl, NOT_OFFERED, reachesUrl, repositoryKey, type NoticeJudgment, type ProjectMatch, type RoutePreview } from "@/src/shared/notice";
import type { DemoApplication, DemoProject, DemoState } from "./seed";
import { appHref } from "./store";
import { demoTrained } from "./training";

type Applicant = { id: string; capabilities: ReadonlySet<string> };
type Data = Record<string, unknown>;

export function repositoryUrls(app: Pick<DemoApplication, "data">): string[] {
  return [...urlsOf(app.data, "repositoryUrl"), ...urlsOf(app.data, "pullRequestUrl")];
}

function openSendBack(state: DemoState, app: { id?: string; applicantId: string }, urls: string[]): string | null {
  const open = state.applications.find(
    (item) =>
      item.id !== app.id &&
      item.applicantId === app.applicantId &&
      item.type === "contribution" &&
      ["returned", "manager_review", "ospo_review", "legal_review"].includes(item.status) &&
      item.history.some((entry) => entry.action === "send_back") &&
      urls.some((url) => mentionsUrl(url, [...(item.sentBackUrls ?? []), ...repositoryUrls(item)])),
  );
  return open ? appHref(open.id) : null;
}

export function demoPolicy(state: DemoState, type: DemoApplication["type"]): DemoApplication["policy"] {
  return { managerRequired: state.settings.managerApproval, legalRequired: type === "publication" && state.settings.legalPublication, ...(isEventType(type) ? { closesByReport: true } : {}) };
}

const projectUrls = (item: DemoProject) => [item.repoUrl, ...(item.otherUrls ?? [])];

export function demoProjectChoices(state: DemoState, actorId: string): ProjectChoice[] {
  const registered = state.projects
    .filter((item) => item.tier !== "prohibited" && item.effectiveStatus !== "excluded")
    .map((item): ProjectChoice => ({ ref: `project:${item.id}`, name: item.name, urls: projectUrls(item), status: item.effectiveStatus === "approved" || item.effectiveStatus === "rereview" ? item.effectiveStatus : "candidate", usable: openForContributions(item) }));
  const requested = state.applications
    .filter((item) => item.type === "project_registration" && item.applicantId === actorId && ["returned", "manager_review", "ospo_review", "legal_review"].includes(item.status))
    .map((item): ProjectChoice => ({ ref: `request:${item.id}`, name: String(item.data.projectName ?? ""), urls: urlsOf(item.data, "repositoryUrl"), status: "requested", usable: false }));
  return [...registered, ...requested].sort((a, b) => a.name.localeCompare(b.name));
}

export function projectAt(state: DemoState, url: string): DemoProject | undefined {
  const rows = state.projects.flatMap((project) => projectUrls(project).map((repoUrl) => ({ project, repoUrl })));
  const near = (list: typeof rows) => nearestProjects(list, (item) => item.repoUrl, url)[0]?.project;
  return near(rows.filter((item) => item.project.effectiveStatus !== "candidate")) ?? near(rows);
}

const openForContributions = (item: DemoProject | undefined) => item?.effectiveStatus === "approved" && (item.tier === "preapproved" || item.tier === "conditional");

function blanketScopes(state: DemoState, applicantId: string, url: string): string[] | null {
  const open = state.projects.filter((item) => item === projectAt(state, url) || (openForContributions(item) && projectUrls(item).some((own) => urlWithin(own, url)))).map((item) => item.id);
  const scopes = state.applications
    .filter((item) => item.type === "blanket_contribution" && item.status === "completed" && item.applicantId === applicantId && urlsOf(item.data, "repositoryUrl").some((approved) => urlWithin(approved, url)) && open.includes(item.policy.grant?.projectId ?? "") && String(item.policy.grant?.expiresOn) >= today())
    .map((item) => String(item.data.scope ?? ""));
  return scopes.length > 0 ? scopes : null;
}

const tokyoDay = (time: number) => new Date(time + 9 * 3_600_000).toISOString().slice(0, 10);
export const today = () => tokyoDay(Date.now());
const qualified = (state: DemoState, userId: string) => state.qualifications.some((item) => item.userId === userId && item.effectiveStatus === "qualified");

export function permitProblem(state: DemoState, type: DemoApplication["type"], applicantId: string, data: Data): { message: string; href: string } | null {
  const urls = urlsOf(data, "repositoryUrl");
  if (type === "project_registration" && (urls.length === 0 || !urls.every(registrable))) return { message: "リポジトリ、または組織のURLを入力してください", href: "" };
  if (type === "community_membership") {
    const pages = urlsOf(data, "communityUrl");
    if (pages.length === 0 || !pages.every((page) => /^https?:\/\/[^/]+/.test(page))) return { message: "コミュニティのURLを入力してください", href: "" };
    return String(data.endsOn) < String(data.startsOn) ? { message: "会員期間の終了日は、開始日より後にしてください", href: "" } : null;
  }
  const closed = state.projects.find((item) => item.tier === "prohibited" && urls.some((url) => projectUrls(item).some((own) => reachesUrl(own, url))));
  if (type !== "project_registration" && type !== "blanket_contribution") return null;
  if (closed) return { message: closed.prohibitionReason || "このプロジェクトへの貢献は禁止されています。", href: "" };
  if (type === "project_registration") {
    const keys = urls.map(repositoryKey);
    const decided = state.projects.some((item) => projectUrls(item).some((own) => keys.includes(repositoryKey(own))) && item.effectiveStatus !== "candidate" && registrationBlocked({ tier: item.tier, status: item.effectiveStatus }));
    return decided ? { message: "このプロジェクトは、OSPOがすでに判断しています。変更は OSPO に相談してください", href: "/projects" } : null;
  }
  if (urls.length === 0 || !urls.every((url) => openForContributions(projectAt(state, url)))) return { message: "登録と承認が済んだプロジェクトだけ申請できます。先に参加プロジェクトの登録を申請してください", href: "/applications/new?type=project_registration" };
  return qualified(state, applicantId) ? null : { message: "包括申請には、有効な貢献者資格が必要です", href: "/account" };
}

export function withPermit(state: DemoState, app: DemoApplication): DemoState {
  if (app.status !== "completed") return state;
  const [url = "", ...otherUrls] = urlsOf(app.data, "repositoryUrl");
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
    otherUrls,
    tier: conditions ? "conditional" : "preapproved",
    effectiveStatus: "approved",
    expiresOn,
    conditions,
    prohibitionReason: "",
    rereviewReason: "",
  };
  return { ...state, projects: [project, ...state.projects.filter((item) => item !== known)] };
}

function matchProject(state: DemoState, urls: string[], pullRequests: string[]): { project: ProjectMatch; reviewedScope: string } {
  const matches = urls.map((url) => matchRepository(state, url));
  const reviewedScope = [...new Set(matches.map((item) => item.reviewedScope).filter(Boolean))].join(" / ");
  const failed = matches.find((item) => item.project !== "ok");
  if (failed || matches.length === 0) return { project: failed?.project ?? "no_url", reviewedScope };
  return { project: pullRequests.every((item) => urls.some((url) => coversUrl(url, item))) ? "ok" : "other_pull_request", reviewedScope };
}

function matchRepository(state: DemoState, url: string): { project: ProjectMatch; reviewedScope: string } {
  if (!repositoryKey(url)) return { project: "no_url", reviewedScope: "" };
  const found = projectAt(state, url);
  if (!found) return { project: "not_listed", reviewedScope: "" };
  const at = (project: ProjectMatch) => ({ project, reviewedScope: found.conditions });
  if (found.effectiveStatus === "rereview") return at("rereview");
  if (found.effectiveStatus !== "approved") return at("not_reviewed");
  if (found.tier !== "preapproved" && found.tier !== "conditional") return at("individual");
  return at("ok");
}

export function demoJudgment(state: DemoState, actor: Applicant, app: Pick<DemoApplication, "type" | "status" | "applicantId"> & { id?: string }, data: Data): NoticeJudgment {
  if (app.type !== "contribution" || !state.settings.fastRouteEnabled) return NOT_OFFERED;
  if (app.status === "returned") return { ...NOT_OFFERED, sentBack: true };
  const urls = urlsOf(data, "repositoryUrl");
  const scopes = urls.map((url) => blanketScopes(state, app.applicantId, url));
  return judge({
    permitted: actor.id === app.applicantId && actor.capabilities.has("note.create"),
    ...matchProject(state, urls, urlsOf(data, "pullRequestUrl")),
    withinScope: data.withinScope === true,
    qualified: qualified(state, app.applicantId),
    blanket: scopes.length > 0 && scopes.every((list) => list !== null) ? [...new Set(scopes.flat() as string[])] : null,
    training: state.courses.some((course) => course.required && course.status === "published") ? { completed: demoTrained(state, app.applicantId), href: "/training" } : null,
    cla: data.claDcoConfirmed === true,
    confidential: data.confidentialClear === true,
    sentBackHref: openSendBack(state, app, urls),
  });
}

export function demoPreview(state: DemoState, actor: Applicant, type: DemoApplication["type"], data: Data): RoutePreview {
  if (hasLongAddress(data)) return { type, policy: demoPolicy(state, type), judgment: NOT_OFFERED, blocked: { message: "URLが長すぎます", href: "" } };
  const judgment = demoJudgment(state, actor, { type, status: "draft", applicantId: actor.id }, data);
  const urls = type === "contribution" || type === "project_registration" || type === "blanket_contribution" ? [...urlsOf(data, "repositoryUrl"), ...urlsOf(data, "pullRequestUrl")] : [];
  const closed = state.projects.find((item) => item.tier === "prohibited" && urls.some((url) => projectUrls(item).some((own) => reachesUrl(own, url))));
  const problem = (type === "community_membership" ? ["communityUrl", "startsOn", "endsOn"] : ["repositoryUrl"]).every((key) => urlsOf(data, key).length > 0) ? permitProblem(state, type, actor.id, data) : null;
  return {
    type,
    policy: { ...agreementPolicy(type, demoPolicy(state, type), data), ...(judgment.allowed ? { notice: "filed" } : {}) },
    judgment,
    blocked: closed ? { message: closed.prohibitionReason || "このプロジェクトへの貢献は禁止されています。", href: "" } : problem,
  };
}

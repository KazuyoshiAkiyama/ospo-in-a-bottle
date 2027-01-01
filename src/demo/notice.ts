// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { isEventType } from "@/src/shared/app-types";
import { agreementPolicy, coversUrl, hasLongAddress, judge, judgeMembership, mentionsUrl, NOT_OFFERED, reachesUrl, repositoryKey, type NoticeJudgment, type ProjectMatch, type RoutePreview } from "@/src/shared/notice";
import type { DemoApplication, DemoState } from "./seed";
import { appHref } from "./store";
import { demoTrained } from "./training";

type Applicant = { id: string; capabilities: ReadonlySet<string> };
type Data = Record<string, unknown>;

export function addressesOf(app: Pick<DemoApplication, "data">): string[] {
  return [app.data.repositoryUrl, app.data.pullRequestUrl, app.data.communityUrl].filter((url) => typeof url === "string");
}

function openSendBack(state: DemoState, app: Pick<DemoApplication, "type" | "applicantId"> & { id?: string }, url: string): string | null {
  const open = state.applications.find(
    (item) =>
      item.id !== app.id &&
      item.applicantId === app.applicantId &&
      item.type === app.type &&
      ["returned", "manager_review", "ospo_review", "legal_review"].includes(item.status) &&
      item.history.some((entry) => entry.action === "send_back") &&
      mentionsUrl(url, [...(item.sentBackUrls ?? []), ...addressesOf(item)]),
  );
  return open ? appHref(open.id) : null;
}

export function demoPolicy(state: DemoState, type: DemoApplication["type"]): DemoApplication["policy"] {
  return { managerRequired: state.settings.managerApproval, legalRequired: type === "publication" && state.settings.legalPublication, ...(isEventType(type) ? { closesByReport: true } : {}) };
}

function matchProject(state: DemoState, url: string, pullRequest: string): { project: ProjectMatch; reviewedScope: string } {
  if (!repositoryKey(url)) return { project: "no_url", reviewedScope: "" };
  const found = state.projects.find((item) => repositoryKey(item.repoUrl) === repositoryKey(url));
  if (!found) return { project: "not_listed", reviewedScope: "" };
  const at = (project: ProjectMatch) => ({ project, reviewedScope: found.conditions });
  if (found.effectiveStatus === "rereview") return at("rereview");
  if (found.effectiveStatus !== "approved") return at("not_reviewed");
  if (found.tier !== "preapproved" && found.tier !== "conditional") return at("individual");
  return at(!pullRequest || coversUrl(url, pullRequest) ? "ok" : "other_pull_request");
}

export function demoJudgment(state: DemoState, actor: Applicant, app: Pick<DemoApplication, "type" | "status" | "applicantId"> & { id?: string }, data: Data): NoticeJudgment {
  if ((app.type !== "contribution" && app.type !== "community_membership") || !state.settings.fastRouteEnabled) return NOT_OFFERED;
  if (app.status === "returned") return { ...NOT_OFFERED, sentBack: true };
  const common = {
    permitted: actor.id === app.applicantId && actor.capabilities.has("note.create"),
    sentBackHref: openSendBack(state, app, String(data.repositoryUrl ?? data.communityUrl ?? "")),
  };
  if (app.type === "community_membership") return judgeMembership(data, common);
  return judge({
    ...common,
    ...matchProject(state, String(data.repositoryUrl ?? ""), String(data.pullRequestUrl ?? "")),
    withinScope: data.withinScope === true,
    qualified: state.qualifications.some((item) => item.userId === app.applicantId && item.effectiveStatus === "qualified"),
    training: state.courses.some((course) => course.required && course.status === "published") ? { completed: demoTrained(state, app.applicantId), href: "/training" } : null,
    cla: data.claDcoConfirmed === true,
    confidential: data.confidentialClear === true,
  });
}

export function demoPreview(state: DemoState, actor: Applicant, type: DemoApplication["type"], data: Data): RoutePreview {
  if (hasLongAddress(data)) return { policy: demoPolicy(state, type), judgment: NOT_OFFERED, blocked: { message: "URLが長すぎます", href: "" } };
  const judgment = demoJudgment(state, actor, { type, status: "draft", applicantId: actor.id }, data);
  const urls = type === "contribution" ? [data.repositoryUrl, data.pullRequestUrl].map((url) => String(url ?? "")) : [];
  const closed = state.projects.find((item) => item.tier === "prohibited" && urls.some((url) => reachesUrl(item.repoUrl, url)));
  return {
    policy: { ...agreementPolicy(type, demoPolicy(state, type), data), ...(judgment.allowed ? { notice: "filed" } : {}) },
    judgment,
    blocked: closed ? { message: closed.prohibitionReason || "このプロジェクトへの貢献は禁止されています。", href: "" } : null,
  };
}

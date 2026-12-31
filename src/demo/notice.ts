// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { coversUrl, judge, NOT_OFFERED, reachesUrl, repositoryKey, type NoticeJudgment, type ProjectMatch, type RoutePreview } from "@/src/shared/notice";
import type { DemoApplication, DemoState } from "./seed";
import { demoTrained } from "./training";

type Applicant = { id: string; capabilities: ReadonlySet<string> };
type Data = Record<string, unknown>;

export function demoPolicy(state: DemoState, type: DemoApplication["type"]): DemoApplication["policy"] {
  const event = type !== "contribution" && type !== "publication";
  return { managerRequired: state.settings.managerApproval, legalRequired: type === "publication" && state.settings.legalPublication, ...(event ? { closesByReport: true } : {}) };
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

export function demoJudgment(state: DemoState, actor: Applicant, app: Pick<DemoApplication, "type" | "status" | "applicantId">, data: Data): NoticeJudgment {
  if (app.type !== "contribution" || !state.settings.fastRouteEnabled) return NOT_OFFERED;
  if (app.status === "returned") return { ...NOT_OFFERED, sentBack: true };
  return judge({
    permitted: actor.id === app.applicantId && actor.capabilities.has("note.create"),
    ...matchProject(state, String(data.repositoryUrl ?? ""), String(data.pullRequestUrl ?? "")),
    withinScope: data.withinScope === true,
    qualified: state.qualifications.some((item) => item.userId === app.applicantId && item.effectiveStatus === "qualified"),
    training: state.courses.some((course) => course.required && course.status === "published") ? { completed: demoTrained(state, app.applicantId), href: "/training" } : null,
    cla: data.claDcoConfirmed === true,
    confidential: data.confidentialClear === true,
  });
}

export function demoPreview(state: DemoState, actor: Applicant, type: DemoApplication["type"], data: Data): RoutePreview {
  const judgment = demoJudgment(state, actor, { type, status: "draft", applicantId: actor.id }, data);
  const urls = type === "contribution" ? [data.repositoryUrl, data.pullRequestUrl].map((url) => String(url ?? "")) : [];
  const closed = state.projects.find((item) => item.tier === "prohibited" && urls.some((url) => reachesUrl(item.repoUrl, url)));
  return {
    policy: { ...demoPolicy(state, type), ...(judgment.allowed ? { notice: "filed" } : {}) },
    judgment,
    blocked: closed ? { message: closed.prohibitionReason || "このプロジェクトへの貢献は禁止されています。", href: "" } : null,
  };
}

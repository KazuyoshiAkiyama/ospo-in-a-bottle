// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { TransitionDef, WorkflowFile } from "./config";
import { AppError } from "./errors";
import type { Actor, AppStatus, Policy, Role, WorkflowAction } from "./types";

export function guardMatches(guard: TransitionDef["guard"], policy: Policy): boolean {
  if (guard === "always") return true;
  if (guard === "managerRequired") return policy.managerRequired;
  if (guard === "managerSkipped") return !policy.managerRequired;
  if (guard === "legalRequired") return policy.legalRequired;
  if (guard === "legalSkipped") return !policy.legalRequired;
  if (guard === "qualificationManagerRequired") return policy.managerRequired;
  if (guard === "qualificationManagerSkipped") return !policy.managerRequired;
  return false;
}

export function findTransition(
  workflow: WorkflowFile,
  status: string,
  action: WorkflowAction,
  policy: Policy,
): TransitionDef {
  const matches = workflow.transitions.filter(
    (item) => item.from === status && item.action === action && guardMatches(item.guard, policy),
  );
  if (matches.length !== 1) {
    throw new AppError("この操作はいまの状態ではできません", 409, "invalid_transition");
  }
  return matches[0];
}

export function availableTransitions(workflow: WorkflowFile, status: string, policy: Policy): TransitionDef[] {
  return workflow.transitions.filter((item) => item.from === status && guardMatches(item.guard, policy));
}

type ApplicationRef = { applicantId: string; managerId: string };

export function hasRole(actor: Actor, role: Role): boolean {
  const roles = actor.roles?.length ? actor.roles : [actor.role];
  return roles.includes(role);
}

export function actorAllows(actor: Actor, application: ApplicationRef, transition: TransitionDef): boolean {
  return transition.roles.some((role) => roleMatches(actor, application, role));
}

function roleMatches(actor: Actor, application: ApplicationRef, role: TransitionDef["roles"][number]): boolean {
  if (role === "admin") return hasRole(actor, "admin");
  if (role === "applicant") return actor.id === application.applicantId;
  if (role === "manager") return hasRole(actor, "manager") && actor.id === application.managerId;
  if (role === "ospo") return hasRole(actor, "ospo");
  if (role === "legal") return hasRole(actor, "legal");
  return false;
}

export const SELF_APPROVAL_WARNING = "デモモードのため、自分の申請を判断しました。";

export function selfApproval(actor: Actor, application: ApplicationRef, action: WorkflowAction, demoMode: boolean): "ok" | "warn" | "block" {
  if (action === "submit" || action === "report" || actor.id !== application.applicantId) return "ok";
  return demoMode ? "warn" : "block";
}

export type RouteStep = {
  key: string;
  label: string;
  state: "done" | "current" | "upcoming" | "skipped";
};

const ORDER: { key: AppStatus | "start"; label: string }[] = [
  { key: "start", label: "申請" },
  { key: "manager_review", label: "上長" },
  { key: "ospo_review", label: "OSPO" },
  { key: "legal_review", label: "法務" },
  { key: "approved", label: "承認" },
  { key: "completed", label: "完了" },
];

export function routeSteps(status: AppStatus, policy: Policy): RouteStep[] {
  const visible = ORDER.filter((step) => {
    if (step.key === "manager_review") return policy.managerRequired;
    if (step.key === "legal_review") return policy.legalRequired;
    if (step.key === "approved") return policy.closesByReport === true;
    return true;
  });
  const rank = (key: string) => {
    if (key === "draft" || key === "returned") return 0;
    if (key === "manager_review") return 1;
    if (key === "ospo_review") return 2;
    if (key === "legal_review") return 3;
    if (key === "approved") return 4;
    if (key === "completed") return policy.closesByReport ? 5 : 4;
    return -1;
  };
  const currentRank = rank(status);
  return visible.map((step) => {
    const stepRank = step.key === "start" ? 0 : rank(step.key);
    let state: RouteStep["state"] = "upcoming";
    if (status === "rejected") state = stepRank < currentRank || currentRank < 0 ? "done" : "upcoming";
    else if (status === "completed") state = "done";
    else if (stepRank < currentRank) state = "done";
    else if (stepRank === currentRank && status !== "draft" && status !== "returned") state = "current";
    else if ((status === "draft" || status === "returned") && step.key === "start") state = "current";
    return { key: step.key, label: step.label, state };
  });
}

export function routeSummary(policy: Policy): string {
  const parts = ["申請"];
  if (policy.managerRequired) parts.push("上長");
  parts.push("OSPO");
  if (policy.legalRequired) parts.push("法務");
  if (policy.closesByReport) parts.push("承認");
  parts.push("完了");
  return parts.join(" → ");
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { coversUrl, judge, NOT_OFFERED, repositoryKey, type NoticeJudgment, type ProjectMatch } from "../shared/notice";
import type { WorkflowFile } from "./config";
import type { Queryable } from "./db";
import { AppError } from "./errors";
import { effectiveProjectStatus, validQualification } from "./prereview";
import { tokyoToday } from "./training";
import { requiredStanding } from "./training-courses";
import type { Actor, FormSnapshot, Policy, StoredSettings } from "./types";
import { actorAllows } from "./workflow";

const JUDGED_FIELDS = ["repositoryUrl", "withinScope", "claDcoConfirmed", "confidentialClear"];

type ProjectRow = { repo_url: string; tier: string; status: string; expires_at: unknown; conditions: string; prohibition_reason: string };

/** What a workflow or a form lacks to complete a request without approval. */
export function noticeGaps(workflow: WorkflowFile, form: FormSnapshot): string[] {
  const gaps = workflow.transitions.some((item) => item.guard === "noticeAllowed") ? [] : ["a transition with guard: noticeAllowed"];
  return [...gaps, ...JUDGED_FIELDS.filter((key) => !form.schema.properties[key] || !form.ui.order.includes(key)).map((key) => `the form field ${key}`)];
}

export async function judgeNotice(
  tx: Queryable,
  input: {
    actor: Actor;
    applicantId: string;
    managerId: string;
    status: string;
    workflow: WorkflowFile;
    form: FormSnapshot;
    policy: Policy;
    data: Record<string, unknown>;
    settings: StoredSettings;
  },
): Promise<NoticeJudgment> {
  const { workflow, form, policy, data } = input;
  if (!input.settings.prereview.fastRouteEnabled || noticeGaps(workflow, form).length > 0) return NOT_OFFERED;
  if (policy.notice === "withheld" || input.status === "returned") return { ...NOT_OFFERED, sentBack: true };
  const transition = workflow.transitions.find((item) => item.from === input.status && item.guard === "noticeAllowed");
  if (!transition) return NOT_OFFERED;
  const today = tokyoToday();
  const project = matchProject(await projects(tx), textAt(data, "repositoryUrl"), textAt(data, "pullRequestUrl"), today);
  const standing = (await requiredStanding(tx, [input.applicantId], today))?.get(input.applicantId);
  return judge({
    permitted: input.actor.id === input.applicantId && actorAllows(input.actor, { applicantId: input.applicantId, managerId: input.managerId }, transition),
    ...project,
    withinScope: data.withinScope === true,
    qualified: Boolean(await validQualification(tx, input.applicantId, today)),
    training: standing ? { completed: standing.state === "satisfied", href: standing.lacking.length === 1 ? `/training/${standing.lacking[0].id}` : "/training" } : null,
    cla: data.claDcoConfirmed === true,
    confidential: data.confidentialClear === true,
  });
}

function projects(tx: Queryable): Promise<ProjectRow[]> {
  return tx.query<ProjectRow>("select repo_url, tier, status, expires_at, conditions, prohibition_reason from projects");
}

function matchProject(all: ProjectRow[], url: string, pullRequest: string, today: string): { project: ProjectMatch; scope: string } {
  const key = repositoryKey(url);
  const found = all.filter((row) => key && repositoryKey(row.repo_url) === key);
  const scope = found.map((row) => row.conditions.trim()).filter(Boolean).join(" / ");
  const verdict = (): ProjectMatch => {
    if (!key) return "no_url";
    if (found.length === 0) return "not_listed";
    const states = found.map((row) => effectiveProjectStatus(row.status, row.expires_at, today));
    if (states.includes("rereview")) return "rereview";
    if (states.some((state) => state !== "approved") || found.some((row) => row.tier === "unset")) return "not_reviewed";
    if (found.some((row) => row.tier !== "preapproved" && row.tier !== "conditional")) return "individual";
    return !pullRequest || coversUrl(url, pullRequest) ? "ok" : "other_pull_request";
  };
  return { project: verdict(), scope };
}

export async function assertContributionAllowed(tx: Queryable, data: Record<string, unknown>): Promise<void> {
  const urls = [textAt(data, "repositoryUrl"), textAt(data, "pullRequestUrl")].filter(Boolean);
  if (urls.length === 0) return;
  const closed = (await projects(tx)).find((row) => row.tier === "prohibited" && urls.some((url) => coversUrl(row.repo_url, url)));
  if (closed) throw new AppError(closed.prohibition_reason.trim() || "このプロジェクトへの貢献は禁止されています。", 400, "contribution_prohibited");
}

function textAt(data: Record<string, unknown>, key: string): string {
  return typeof data[key] === "string" ? (data[key] as string).trim() : "";
}

export function spotCheckTarget(id: string, rate: number): boolean {
  if (rate <= 0) return false;
  if (rate >= 1) return true;
  const value = parseInt(createHash("sha256").update(id).digest("hex").slice(0, 8), 16) / 0xffffffff;
  return value < rate;
}

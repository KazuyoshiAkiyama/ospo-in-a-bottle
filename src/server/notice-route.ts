// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import type { AppType } from "../shared/app-types";
import { coversUrl, hasLongAddress, judge, judgeMembership, mentionsUrl, NOT_OFFERED, reachesUrl, repositoryKey, type NoticeJudgment, type ProjectMatch } from "../shared/notice";
import type { WorkflowFile } from "./config";
import type { Queryable } from "./db";
import { AppError } from "./errors";
import { isFiscalYearLocked } from "./fiscal";
import { canSeeProject, effectiveProjectStatus, validQualification } from "./prereview";
import { tokyoToday } from "./training";
import { requiredStanding } from "./training-courses";
import type { Actor, FormSnapshot, Policy, StoredSettings } from "./types";
import { actorAllows } from "./workflow";

/** The types that can complete as a notice, with the form fields that the judgment reads. */
export const NOTICE_TYPES = {
  contribution: { addresses: ["repositoryUrl", "pullRequestUrl"], fields: ["repositoryUrl", "withinScope", "claDcoConfirmed", "confidentialClear"] },
  community_membership: { addresses: ["communityUrl"], fields: ["communityUrl", "noFee", "noCompanyAgreement", "personalCapacity", "confidentialClear"] },
};

function isNoticeType(type: string): type is keyof typeof NOTICE_TYPES {
  return Object.hasOwn(NOTICE_TYPES, type);
}

export function addressesOf(type: AppType, data: Record<string, unknown>): string[] {
  return isNoticeType(type) ? NOTICE_TYPES[type].addresses.map((key) => data[key]).filter((url) => typeof url === "string") : [];
}

type ProjectRow = { requested_by: string | null; repo_url: string; tier: string; status: string; expires_at: unknown; conditions: string; prohibition_reason: string };

export function noticeGaps(workflow: WorkflowFile, form: FormSnapshot): string[] {
  const type = workflow.applicationType;
  if (!isNoticeType(type)) return ["a judgment for this type"];
  const gaps = ["noticeAllowed", "noticeFiled"].filter((guard) => !workflow.transitions.some((item) => item.guard === guard)).map((guard) => `a transition with guard: ${guard}`);
  return [...gaps, ...NOTICE_TYPES[type].fields.filter((key) => !form.schema.properties[key] || !form.ui.order.includes(key)).map((key) => `the form field ${key}`)];
}

export function assertAddressLength(data: Record<string, unknown>): void {
  if (hasLongAddress(data)) throw new AppError("URLが長すぎます", 400, "validation");
}

export async function judgeNotice(
  tx: Queryable,
  input: {
    actor: Actor;
    applicantId: string;
    managerId: string;
    status: string;
    applicationId: string;
    renewedFrom: string | null;
    workflow: WorkflowFile;
    form: FormSnapshot;
    policy: Policy;
    data: Record<string, unknown>;
    settings: StoredSettings;
  },
): Promise<NoticeJudgment> {
  const { workflow, form, policy, data } = input;
  if (hasLongAddress(data)) return NOT_OFFERED;
  if (!input.settings.prereview.fastRouteEnabled || noticeGaps(workflow, form).length > 0) return NOT_OFFERED;
  if (policy.notice === "withheld" || input.status === "returned" || (await renewsWithheld(tx, input.renewedFrom))) return { ...NOT_OFFERED, sentBack: true };
  const transition = workflow.transitions.find((item) => item.from === input.status && item.guard === "noticeAllowed");
  if (!transition) return NOT_OFFERED;
  const type = workflow.applicationType as keyof typeof NOTICE_TYPES;
  const common = {
    permitted: input.actor.id === input.applicantId && actorAllows(input.actor, { applicantId: input.applicantId, managerId: input.managerId }, transition),
    sentBackHref: await openSendBack(tx, { type, applicantId: input.applicantId, applicationId: input.applicationId, url: textAt(data, NOTICE_TYPES[type].addresses[0]), settings: input.settings }),
  };
  if (type === "community_membership") return judgeMembership(data, common);
  const today = tokyoToday();
  const project = matchProject(input.actor, await projects(tx), textAt(data, "repositoryUrl"), textAt(data, "pullRequestUrl"), today);
  const standing = (await requiredStanding(tx, [input.applicantId], today))?.get(input.applicantId);
  return judge({
    ...common,
    ...project,
    withinScope: data.withinScope === true,
    qualified: Boolean(await validQualification(tx, input.applicantId, today)),
    training: standing ? { completed: standing.state === "satisfied", href: standing.lacking.length === 1 ? `/training/${standing.lacking[0].id}` : "/training" } : null,
    cla: data.claDcoConfirmed === true,
    confidential: data.confidentialClear === true,
  });
}

async function renewsWithheld(tx: Queryable, source: string | null): Promise<boolean> {
  if (!source) return false;
  const rows = await tx.query(
    `with recursive source(id) as (
       select $1 union select a.renewed_from from applications a join source on a.id = source.id where a.renewed_from is not null
     )
     select 1 from applications where id in (select id from source) and json_extract(policy, '$.notice') = 'withheld' limit 1`,
    [source],
  );
  return rows.length > 0;
}

const UNDER_REVIEW = "('returned', 'manager_review', 'ospo_review', 'legal_review')";

// Audit log, not version reason: a workflow may send back without a new version.
async function openSendBack(tx: Queryable, input: { type: keyof typeof NOTICE_TYPES; applicantId: string; applicationId: string; url: string; settings: StoredSettings }): Promise<string | null> {
  const rows = await tx.query<{ id: string; fiscal_year: number; data: Record<string, unknown>; sent: unknown[] }>(
    `select a.id, a.fiscal_year, v.data,
       (select json_group_array(sent.value) from audit_events e, json_each(e.payload, '$.addresses') sent where e.entity_type = 'application' and e.entity_id = a.id and e.action = 'send_back') as sent
     from applications a join application_versions v on v.application_id = a.id
     where a.applicant_id = $1 and a.id <> $2 and a.type = $3 and a.status in ${UNDER_REVIEW}
       and exists (select 1 from audit_events e where e.entity_type = 'application' and e.entity_id = a.id and e.action = 'send_back')
     order by a.updated_at desc`,
    [input.applicantId, input.applicationId, input.type],
  );
  const open = rows.find(
    (row) => !isFiscalYearLocked(Number(row.fiscal_year), input.settings) && mentionsUrl(input.url, [...addressesOf(input.type, row.data), ...row.sent]),
  );
  return open ? `/applications/${open.id}` : null;
}

function projects(tx: Queryable): Promise<ProjectRow[]> {
  return tx.query<ProjectRow>("select requested_by, repo_url, tier, status, expires_at, conditions, prohibition_reason from projects");
}

function matchProject(actor: Actor, all: ProjectRow[], url: string, pullRequest: string, today: string): { project: ProjectMatch; reviewedScope: string } {
  const key = repositoryKey(url);
  const matches = all.filter((row) => key && repositoryKey(row.repo_url) === key);
  const decided = matches.filter((row) => row.status !== "candidate");
  const found = decided.length > 0 ? decided : matches;
  const visible = found.filter((row) => canSeeProject(actor, row, effectiveProjectStatus(row.status, row.expires_at, today)));
  const reviewedScope = visible.map((row) => row.conditions.trim()).filter(Boolean).join(" / ");
  const verdict = (): ProjectMatch => {
    if (!key) return "no_url";
    if (found.length === 0) return "not_listed";
    const states = found.map((row) => effectiveProjectStatus(row.status, row.expires_at, today));
    if (states.includes("rereview")) return "rereview";
    if (states.some((state) => state !== "approved") || found.some((row) => row.tier === "unset")) return "not_reviewed";
    if (found.some((row) => row.tier !== "preapproved" && row.tier !== "conditional")) return "individual";
    return !pullRequest || coversUrl(url, pullRequest) ? "ok" : "other_pull_request";
  };
  const project = verdict();
  return { project: project !== "ok" && project !== "no_url" && visible.length === 0 ? "not_listed" : project, reviewedScope };
}

export async function assertContributionAllowed(tx: Queryable, data: Record<string, unknown>): Promise<void> {
  assertAddressLength(data);
  const urls = [textAt(data, "repositoryUrl"), textAt(data, "pullRequestUrl")].filter(Boolean);
  if (urls.length === 0) return;
  const closed = (await projects(tx)).find((row) => row.tier === "prohibited" && urls.some((url) => reachesUrl(row.repo_url, url)));
  if (closed) throw new AppError((closed.status === "excluded" ? "" : closed.prohibition_reason.trim()) || "このプロジェクトへの貢献は禁止されています。", 400, "contribution_prohibited");
}

function textAt(data: Record<string, unknown>, key: string): string {
  return typeof data[key] === "string" ? data[key].trim() : "";
}

export function spotCheckTarget(id: string, rate: number): boolean {
  if (rate <= 0) return false;
  if (rate >= 1) return true;
  const value = parseInt(createHash("sha256").update(id).digest("hex").slice(0, 8), 16) / 0xffffffff;
  return value < rate;
}

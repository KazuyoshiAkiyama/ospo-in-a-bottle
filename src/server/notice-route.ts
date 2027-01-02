// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { urlsOf } from "../shared/form-values";
import { coversUrl, hasLongAddress, judge, mentionsUrl, NOT_OFFERED, reachesUrl, repositoryKey, type NoticeJudgment, type ProjectMatch } from "../shared/notice";
import type { WorkflowFile } from "./config";
import type { Queryable } from "./db";
import { AppError } from "./errors";
import { isFiscalYearLocked } from "./fiscal";
import { allProjects, blanketScopes, projectsAt, type ProjectRow } from "./permits";
import { canSeeProject, effectiveProjectStatus, validQualification } from "./prereview";
import { tokyoToday } from "./training";
import { requiredStanding } from "./training-courses";
import type { Actor, FormSnapshot, Policy, StoredSettings } from "./types";
import { actorAllows } from "./workflow";

const JUDGED_FIELDS = ["repositoryUrl", "withinScope", "claDcoConfirmed", "confidentialClear"];

export function noticeGaps(workflow: WorkflowFile, form: FormSnapshot): string[] {
  const gaps = ["noticeAllowed", "noticeFiled"].filter((guard) => !workflow.transitions.some((item) => item.guard === guard)).map((guard) => `a transition with guard: ${guard}`);
  return [...gaps, ...JUDGED_FIELDS.filter((key) => !form.schema.properties[key] || !form.ui.order.includes(key)).map((key) => `the form field ${key}`)];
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
  const today = tokyoToday();
  const urls = urlsOf(data, "repositoryUrl");
  const project = matchProject(input.actor, await allProjects(tx), urls, urlsOf(data, "pullRequestUrl"), today);
  const standing = (await requiredStanding(tx, [input.applicantId], today))?.get(input.applicantId);
  const scopes = await Promise.all(urls.map((url) => blanketScopes(tx, input.applicantId, url, today)));
  const blanket = scopes.every((list) => list.length > 0) ? [...new Set(scopes.flat())] : [];
  return judge({
    permitted: input.actor.id === input.applicantId && actorAllows(input.actor, { applicantId: input.applicantId, managerId: input.managerId }, transition),
    ...project,
    withinScope: data.withinScope === true,
    blanket: blanket.length > 0 ? blanket : null,
    qualified: Boolean(await validQualification(tx, input.applicantId, today)),
    training: standing ? { completed: standing.state === "satisfied", href: standing.lacking.length === 1 ? `/training/${standing.lacking[0].id}` : "/training" } : null,
    cla: data.claDcoConfirmed === true,
    confidential: data.confidentialClear === true,
    sentBackHref: await openSendBack(tx, { applicantId: input.applicantId, applicationId: input.applicationId, urls, settings: input.settings }),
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
async function openSendBack(tx: Queryable, input: { applicantId: string; applicationId: string; urls: string[]; settings: StoredSettings }): Promise<string | null> {
  const rows = await tx.query<{ id: string; fiscal_year: number; data: Record<string, unknown>; sent: unknown[] }>(
    `select a.id, a.fiscal_year, v.data,
       (select json_group_array(sent.value) from audit_events e, json_each(e.payload, '$.addresses') sent where e.entity_type = 'application' and e.entity_id = a.id and e.action = 'send_back') as sent
     from applications a join application_versions v on v.application_id = a.id
     where a.applicant_id = $1 and a.id <> $2 and a.type = 'contribution' and a.status in ${UNDER_REVIEW}
       and exists (select 1 from audit_events e where e.entity_type = 'application' and e.entity_id = a.id and e.action = 'send_back')
     order by a.updated_at desc`,
    [input.applicantId, input.applicationId],
  );
  const open = rows.find((row) => {
    const mentioned = [...urlsOf(row.data, "repositoryUrl"), ...urlsOf(row.data, "pullRequestUrl"), ...row.sent];
    return !isFiscalYearLocked(Number(row.fiscal_year), input.settings) && input.urls.some((url) => mentionsUrl(url, mentioned));
  });
  return open ? `/applications/${open.id}` : null;
}

/** Every repository must pass, and the first one that does not pass gives the reason. */
function matchProject(actor: Actor, all: ProjectRow[], urls: string[], pullRequests: string[], today: string): { project: ProjectMatch; reviewedScope: string } {
  const matches = urls.map((url) => matchRepository(actor, all, url, today));
  const reviewedScope = [...new Set(matches.map((item) => item.reviewedScope).filter(Boolean))].join(" / ");
  const failed = matches.find((item) => item.project !== "ok");
  if (failed || matches.length === 0) return { project: failed?.project ?? "no_url", reviewedScope };
  return { project: pullRequests.every((item) => urls.some((url) => coversUrl(url, item))) ? "ok" : "other_pull_request", reviewedScope };
}

function matchRepository(actor: Actor, all: ProjectRow[], url: string, today: string): { project: ProjectMatch; reviewedScope: string } {
  const key = repositoryKey(url);
  const found = projectsAt(all, url);
  const visible = found.filter((row) => canSeeProject(actor, row, effectiveProjectStatus(row.status, row.expires_at, today)));
  const reviewedScope = visible.map((row) => row.conditions.trim()).filter(Boolean).join(" / ");
  const verdict = (): ProjectMatch => {
    if (!key) return "no_url";
    if (found.length === 0) return "not_listed";
    const states = found.map((row) => effectiveProjectStatus(row.status, row.expires_at, today));
    if (states.includes("rereview")) return "rereview";
    if (states.some((state) => state !== "approved") || found.some((row) => row.tier === "unset")) return "not_reviewed";
    if (found.some((row) => row.tier !== "preapproved" && row.tier !== "conditional")) return "individual";
    return "ok";
  };
  const project = verdict();
  return { project: project !== "ok" && project !== "no_url" && visible.length === 0 ? "not_listed" : project, reviewedScope };
}

export async function assertContributionAllowed(tx: Queryable, data: Record<string, unknown>): Promise<void> {
  assertAddressLength(data);
  const urls = [...urlsOf(data, "repositoryUrl"), ...urlsOf(data, "pullRequestUrl")];
  if (urls.length === 0) return;
  const closed = (await allProjects(tx)).find((row) => row.tier === "prohibited" && urls.some((url) => reachesUrl(row.repo_url, url)));
  if (closed) throw new AppError((closed.status === "excluded" ? "" : closed.prohibition_reason.trim()) || "このプロジェクトへの貢献は禁止されています。", 400, "contribution_prohibited");
}

export function spotCheckTarget(id: string, rate: number): boolean {
  if (rate <= 0) return false;
  if (rate >= 1) return true;
  const value = parseInt(createHash("sha256").update(id).digest("hex").slice(0, 8), 16) / 0xffffffff;
  return value < rate;
}

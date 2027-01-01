// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import type { AppType } from "../shared/app-types";
import { nearestProjects, registrable, registrationBlocked, repositoryKey, urlWithin } from "../shared/notice";
import { safeHttpUrl } from "../shared/safe-url";
import { appendAudit } from "./audit";
import { sql, type Queryable } from "./db";
import { AppError } from "./errors";
import { canSeeProject, effectiveProjectStatus, normalizeRepoUrl, validQualification } from "./prereview";
import { addMonths, tokyoToday } from "./training";
import type { Actor, Policy, StoredSettings } from "./types";

export type ProjectRow = {
  id: string;
  name: string;
  requested_by: string | null;
  repo_url: string;
  tier: string;
  status: string;
  expires_at: unknown;
  conditions: string;
  prohibition_reason: string;
};

type Request = { applicantId: string; applicationId: string; type: AppType; data: Record<string, unknown>; settings: StoredSettings };

export function allProjects(tx: Queryable): Promise<ProjectRow[]> {
  return tx.query<ProjectRow>("select id, name, requested_by, repo_url, tier, status, expires_at, conditions, prohibition_reason from projects");
}

export function projectsAt(all: ProjectRow[], url: string): ProjectRow[] {
  const decided = nearestProjects(all.filter((row) => row.status !== "candidate"), (row) => row.repo_url, url);
  return decided.length > 0 ? decided : nearestProjects(all, (row) => row.repo_url, url);
}

export function openForContributions(row: ProjectRow, today: string): boolean {
  return effectiveProjectStatus(row.status, row.expires_at, today) === "approved" && (row.tier === "preapproved" || row.tier === "conditional");
}

const BLANKET_MONTHS = 12;

const dayBefore = (day: string) => new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
const text = (data: Record<string, unknown>, key: string) => String(data[key] ?? "").trim();

function unavailable(message: string, href: string): AppError {
  return new AppError(message, 400, "permit_unavailable", { href });
}

export async function assertPermitPossible(tx: Queryable, input: Pick<Request, "applicantId" | "type" | "data">): Promise<void> {
  const url = text(input.data, "repositoryUrl");
  if (input.type === "project_registration" && (!safeHttpUrl(url) || !registrable(url))) throw unavailable("リポジトリ、または組織のURLを入力してください", "");
  if (input.type === "project_registration" && (await sameProject(tx, url)).some((row) => row.status !== "candidate" && registrationBlocked(row))) {
    throw unavailable("このプロジェクトは、OSPOがすでに判断しています。変更は OSPO に相談してください", "/projects");
  }
  if (input.type === "community_membership") {
    if (!safeHttpUrl(text(input.data, "communityUrl"))) throw unavailable("コミュニティのURLを入力してください", "");
    if (text(input.data, "endsOn") < text(input.data, "startsOn")) throw unavailable("会員期間の終了日は、開始日より後にしてください", "");
  }
  if (input.type === "blanket_contribution") await blanketProject(tx, input.applicantId, url);
}

async function sameProject(tx: Queryable, url: string): Promise<ProjectRow[]> {
  return (await allProjects(tx)).filter((row) => repositoryKey(row.repo_url) === repositoryKey(url));
}

async function blanketProject(tx: Queryable, applicantId: string, url: string): Promise<ProjectRow> {
  const today = tokyoToday();
  const found = projectsAt(await allProjects(tx), url);
  if (found.length === 0 || !found.every((row) => openForContributions(row, today))) throw unavailable("登録と承認が済んだプロジェクトだけ申請できます。先に参加プロジェクトの登録を申請してください", "/applications/new?type=project_registration");
  if (!(await validQualification(tx, applicantId, today))) throw unavailable("包括申請には、有効な貢献者資格が必要です", "/account");
  return found[0];
}

export async function grantBlanket(tx: Queryable, input: Pick<Request, "applicantId" | "data">): Promise<NonNullable<Policy["grant"]>> {
  const project = await blanketProject(tx, input.applicantId, text(input.data, "repositoryUrl"));
  return { projectId: project.id, expiresOn: dayBefore(addMonths(tokyoToday(), BLANKET_MONTHS)) };
}

export async function approveRegistration(tx: Queryable, input: Request & { actorId: string }): Promise<void> {
  await assertPermitPossible(tx, input);
  const url = text(input.data, "repositoryUrl");
  const known = await sameProject(tx, url);
  const decided = known.filter((row) => row.status !== "candidate");
  const conditions = text(input.data, "scope") || (decided.find((row) => row.conditions)?.conditions ?? "");
  const targets = decided.length > 0 ? decided : known.slice(0, 1);
  for (const repoUrl of targets.length > 0 ? targets.map((row) => row.repo_url) : [normalizeRepoUrl(url)]) {
    const [row] = await tx.query<{ id: string }>(
      `insert into projects (id, name, repo_url, tier, conditions, status, requested_by, decided_by, decided_at, expires_at)
       values ($1, $2, $3, $4, $5, 'approved', $6, $7, now(), $8)
       on conflict (repo_url) do update set name = excluded.name, tier = excluded.tier, conditions = excluded.conditions, prohibition_reason = '', status = 'approved',
         decided_by = excluded.decided_by, decided_at = excluded.decided_at, expires_at = excluded.expires_at, rereview_reason = ''
       returning id`,
      [
        randomUUID(),
        text(input.data, "projectName"),
        repoUrl,
        conditions ? "conditional" : "preapproved",
        conditions,
        input.applicantId,
        input.actorId,
        `${addMonths(tokyoToday(), input.settings.prereview.projectValidityMonths)}T03:00:00.000Z`,
      ],
    );
    await appendAudit(tx, { entityType: "project", entityId: row.id, actorUserId: input.actorId, action: "decide", toStatus: "approved", payload: { applicationId: input.applicationId, repoUrl, conditions } });
  }
}

export async function blanketScopes(tx: Queryable, applicantId: string, url: string, today: string): Promise<string[]> {
  const rows = await tx.query<{ policy: Policy; data: Record<string, unknown> }>(
    `select a.policy, v.data from applications a join application_versions v on v.application_id = a.id and v.version_number = a.current_version
     where a.applicant_id = $1 and a.type = 'blanket_contribution' and a.status = 'completed'`,
    [applicantId],
  );
  // The project condition reports a closed project at the URL itself, so only a closed organization above it counts here.
  const all = await allProjects(tx);
  const above = all.filter((row) => row.status !== "candidate" && urlWithin(row.repo_url, url));
  const closed = new Set(above.filter((row) => !openForContributions(row, today)).map((row) => repositoryKey(row.repo_url)));
  const open = new Set([...projectsAt(all, url), ...above.filter((row) => !closed.has(repositoryKey(row.repo_url)))].map((row) => row.id));
  return rows
    .filter(({ data }) => urlWithin(text(data, "repositoryUrl"), url))
    .filter(({ policy }) => policy.grant && policy.grant.expiresOn >= today && open.has(policy.grant.projectId))
    .map(({ data }) => text(data, "scope"));
}

export async function projectFor(actor: Actor, url: string) {
  const today = tokyoToday();
  const row = projectsAt(await allProjects({ query: sql }), url).find((item) => canSeeProject(actor, item, effectiveProjectStatus(item.status, item.expires_at, today)));
  return row ? { id: row.id, name: row.name, repoUrl: row.repo_url, tier: row.tier, status: effectiveProjectStatus(row.status, row.expires_at, today), conditions: row.conditions } : null;
}

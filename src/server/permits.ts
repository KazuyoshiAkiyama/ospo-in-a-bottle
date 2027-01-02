// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import type { AppType } from "../shared/app-types";
import { urlsOf, type ProjectChoice } from "../shared/form-values";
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

/** A project with several repositories has one row for each of them. */
export function allProjects(tx: Queryable): Promise<ProjectRow[]> {
  return tx.query<ProjectRow>(
    `select p.id, p.name, p.requested_by, u.repo_url, p.tier, p.status, p.expires_at, p.conditions, p.prohibition_reason
     from projects p join (select id as project_id, repo_url from projects union all select project_id, repo_url from project_repositories) u on u.project_id = p.id`,
  );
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
  const urls = urlsOf(input.data, "repositoryUrl");
  if (input.type === "project_registration") {
    if (urls.length === 0 || !urls.every((url) => safeHttpUrl(url) && registrable(url))) throw unavailable("リポジトリ、または組織のURLを入力してください", "");
    const decided = (await sameProjects(tx, urls)).filter((row) => row.status !== "candidate");
    if (decided.some(registrationBlocked)) throw unavailable("このプロジェクトは、OSPOがすでに判断しています。変更は OSPO に相談してください", "/projects");
    const [first] = decided;
    if (decided.some((row) => row.id !== first.id && repositoryKey(row.repo_url) !== repositoryKey(first.repo_url))) throw unavailable("別々のプロジェクトとして登録済みのURLが混ざっています。プロジェクトごとに申請してください", "/projects");
  }
  if (input.type === "community_membership") {
    const pages = urlsOf(input.data, "communityUrl");
    if (pages.length === 0 || !pages.every((url) => safeHttpUrl(url))) throw unavailable("コミュニティのURLを入力してください", "");
    if (text(input.data, "endsOn") < text(input.data, "startsOn")) throw unavailable("会員期間の終了日は、開始日より後にしてください", "");
  }
  if (input.type === "blanket_contribution") await blanketProject(tx, input.applicantId, urls);
}

async function sameProjects(tx: Queryable, urls: string[]): Promise<ProjectRow[]> {
  const keys = new Set(urls.map(repositoryKey));
  return (await allProjects(tx)).filter((row) => keys.has(repositoryKey(row.repo_url)));
}

async function blanketProject(tx: Queryable, applicantId: string, urls: string[]): Promise<ProjectRow> {
  const today = tokyoToday();
  const all = await allProjects(tx);
  const at = urls.map((url) => projectsAt(all, url));
  const found = at.flat();
  if (found.length === 0 || at.some((rows) => rows.length === 0) || !found.every((row) => openForContributions(row, today))) throw unavailable("登録と承認が済んだプロジェクトだけ申請できます。先に参加プロジェクトの登録を申請してください", "/applications/new?type=project_registration");
  if (!(await validQualification(tx, applicantId, today))) throw unavailable("包括申請には、有効な貢献者資格が必要です", "/account");
  const shared = at[0].find((row) => at.every((rows) => rows.some((other) => other.id === row.id)));
  if (!shared) throw unavailable("URLが複数のプロジェクトにまたがっています。包括申請はプロジェクトごとに出してください", "/projects");
  return shared;
}

export async function grantBlanket(tx: Queryable, input: Pick<Request, "applicantId" | "data">): Promise<NonNullable<Policy["grant"]>> {
  const project = await blanketProject(tx, input.applicantId, urlsOf(input.data, "repositoryUrl"));
  return { projectId: project.id, expiresOn: dayBefore(addMonths(tokyoToday(), BLANKET_MONTHS)) };
}

export async function approveRegistration(tx: Queryable, input: Request & { actorId: string }): Promise<void> {
  await assertPermitPossible(tx, input);
  const urls = urlsOf(input.data, "repositoryUrl");
  const known = [...new Map((await sameProjects(tx, urls)).map((row) => [row.id, row])).values()];
  const decided = known.filter((row) => row.status !== "candidate");
  const conditions = text(input.data, "scope") || (decided.find((row) => row.conditions)?.conditions ?? "");
  const ids = (decided.length > 0 ? decided : known.slice(0, 1)).map((row) => row.id);
  if (ids.length === 0) {
    ids.push(randomUUID());
    await tx.query("insert into projects (id, name, repo_url, tier, status, requested_by) values ($1, $2, $3, 'unset', 'candidate', $4)", [ids[0], text(input.data, "projectName"), normalizeRepoUrl(urls[0]), input.applicantId]);
  }
  const expiresAt = `${addMonths(tokyoToday(), input.settings.prereview.projectValidityMonths)}T03:00:00.000Z`;
  for (const id of ids) {
    await tx.query(
      `update projects set name = $2, tier = $3, conditions = $4, prohibition_reason = '', status = 'approved', decided_by = $5, decided_at = now(), expires_at = $6, rereview_reason = '' where id = $1`,
      [id, text(input.data, "projectName"), conditions ? "conditional" : "preapproved", conditions, input.actorId, expiresAt],
    );
    await appendAudit(tx, { entityType: "project", entityId: id, actorUserId: input.actorId, action: "decide", toStatus: "approved", payload: { applicationId: input.applicationId, repoUrls: urls, conditions } });
  }
  const taken = new Set((await allProjects(tx)).filter((row) => row.status !== "candidate").map((row) => repositoryKey(row.repo_url)));
  for (const url of urls) {
    if (taken.has(repositoryKey(url))) continue;
    taken.add(repositoryKey(url));
    await tx.query("insert into project_repositories (repo_url, project_id) values ($1, $2)", [normalizeRepoUrl(url), ids[0]]);
  }
}

/** A contribution is provisional until every one of its projects has an approved registration. */
export async function isProvisional(tx: Queryable, data: Record<string, unknown>): Promise<boolean> {
  const all = await allProjects(tx);
  return !urlsOf(data, "repositoryUrl").every((url) => projectsAt(all, url).some((row) => row.status === "approved" || row.status === "rereview"));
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
    .filter(({ data }) => urlsOf(data, "repositoryUrl").some((approved) => urlWithin(approved, url)))
    .filter(({ policy }) => policy.grant && policy.grant.expiresOn >= today && open.has(policy.grant.projectId))
    .map(({ data }) => text(data, "scope"));
}

export async function projectFor(actor: Actor, urls: string[]) {
  const today = tokyoToday();
  const all = await allProjects({ query: sql });
  const row = urls.flatMap((url) => projectsAt(all, url)).find((item) => canSeeProject(actor, item, effectiveProjectStatus(item.status, item.expires_at, today)));
  return row ? { id: row.id, name: row.name, repoUrl: row.repo_url, tier: row.tier, status: effectiveProjectStatus(row.status, row.expires_at, today), conditions: row.conditions } : null;
}

export async function projectChoices(actor: Actor): Promise<ProjectChoice[]> {
  const today = tokyoToday();
  const choices = new Map<string, ProjectChoice>();
  for (const row of await allProjects({ query: sql })) {
    const status = effectiveProjectStatus(row.status, row.expires_at, today);
    if (row.status === "excluded" || row.tier === "prohibited" || !canSeeProject(actor, row, status)) continue;
    const known = choices.get(row.id);
    if (known) known.urls.push(row.repo_url);
    else choices.set(row.id, { ref: `project:${row.id}`, name: row.name, urls: [row.repo_url], status: status === "approved" || status === "rereview" ? status : "candidate", usable: openForContributions(row, today) });
  }
  const requests = await sql<{ id: string; data: Record<string, unknown> }>(
    `select a.id, v.data from applications a join application_versions v on v.application_id = a.id and v.version_number = a.current_version
     where a.type = 'project_registration' and a.applicant_id = $1 and a.status in ('returned', 'manager_review', 'ospo_review', 'legal_review') order by a.created_at`,
    [actor.id],
  );
  const requested = requests.map(({ id, data }): ProjectChoice => ({ ref: `request:${id}`, name: text(data, "projectName"), urls: urlsOf(data, "repositoryUrl"), status: "requested", usable: false }));
  return [...choices.values(), ...requested].sort((a, b) => a.name.localeCompare(b.name));
}

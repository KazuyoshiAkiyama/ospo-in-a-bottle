// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { seesAllQualifications } from "../shared/navigation";
import { moduleEnabled } from "./modules";
import { createHash, randomUUID } from "node:crypto";
import { safeNotify } from "../plugins";
import type { NotifyEvent } from "../plugins/types";
import { appendAudit } from "./audit";
import { can, requireCapability } from "./authorize";
import { createApplication } from "./applications";
import { loadAllWorkflows, type WorkflowFile } from "./config";
import { asIso, sql, withTransaction, type Queryable } from "./db";
import { recordDomainEvent } from "./domain-events";
import { validOn } from "./qualification-status";
import { AppError } from "./errors";
import { currentFiscalYear } from "./fiscal";
import { latestInsight } from "./insight";
import { assertManagerAvailable, chosenManager, managerToStore } from "./managers";
import { getSettings } from "./settings";
import { addMonths, assertCourseRecord, tokyoToday } from "./training";
import type { Actor, Policy, StoredSettings, WorkflowAction } from "./types";
import { actorOf, findUserById } from "./users";
import { safeHttpUrl } from "../shared/safe-url";
import { actorAllows, availableTransitions, findTransition, selfApproval, SELF_APPROVAL_WARNING } from "./workflow";

function safeChangeUrl(value: string | undefined): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  const safe = safeHttpUrl(raw);
  if (!safe) throw new AppError("変更のURLは http または https だけです", 400, "validation");
  return safe.slice(0, 300);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TIERS = ["preapproved", "conditional", "individual", "prohibited"] as const;
export type ProjectTier = (typeof TIERS)[number];

const TIER_LABEL: Record<string, string> = {
  unset: "未設定",
  preapproved: "事前承認",
  conditional: "条件付き",
  individual: "個別の申請が必要",
  prohibited: "貢献禁止",
};

const PROJECT_STATUS_LABEL: Record<string, string> = {
  candidate: "候補",
  approved: "審査済み",
  rereview: "再審査待ち",
  excluded: "除外",
};

const QUALIFICATION_STATUS_LABEL: Record<string, string> = {
  draft: "下書き",
  returned: "差戻し",
  manager_consent: "上長同意待ち",
  ospo_review: "OSPO確認中",
  qualified: "資格有効",
  expired: "資格期限切れ",
  suspended: "資格停止中",
};

const NOTE_STATUS_LABEL: Record<string, string> = {
  draft: "下書き",
  notified: "届け出済み",
  recorded: "記録済み",
  converted: "通常申請へ切替",
};

export type ProjectView = {
  id: string;
  name: string;
  repoUrl: string;
  tier: string;
  tierLabel: string;
  status: string;
  effectiveStatus: string;
  statusLabel: string;
  conditions: string;
  prohibitionReason: string;
  expiresOn: string | null;
  rereviewReason: string;
  decidedAt: string | null;
  requestedBy: string | null;
  warnings: { condition: string; message: string }[];
  insight: {
    fetchedAt: string;
    score: number | null;
    license: string | null;
    licenseNote: string;
    lastActivityAt: string | null;
    inactivityDays: number | null;
    vulnerabilities: { id: string; severity: string; cvss: number | null }[];
    warnings: { condition: string; message: string }[];
  } | null;
};

export type QualificationView = {
  id: string;
  developerId: string;
  developerName: string;
  managerId: string;
  managerName: string;
  status: string;
  effectiveStatus: string;
  statusLabel: string;
  expiresOn: string | null;
  suspendedAt: string | null;
  suspendReason: string;
  grantedAt: string | null;
  note: string;
  conflictOfInterest: boolean;
  claSigningAuthority: boolean;
  accountUsageConfirmed: boolean;
  lockVersion: number;
  renewedFrom: string | null;
  scopes: string[];
  reviewNotes: string;
  approverName: string;
  accounts: import("./qualification-profile").QualificationAccount[];
  trainingState: "satisfied" | "expired" | "missing";
  trainingExpiresOn: string | null;
};

export type NoteView = {
  id: string;
  developerId: string;
  developerName: string;
  projectId: string;
  projectName: string;
  repoUrl: string;
  content: string;
  status: string;
  statusLabel: string;
  fallbackApplicationId: string | null;
  fallbackReason: string;
  spotCheckTarget: boolean;
  outOfScope: boolean;
  lockVersion: number;
  contributedOn: string | null;
  changeUrl: string;
  changeCategory: string;
};

type ProjectRow = {
  id: string;
  name: string;
  repo_url: string;
  tier: string;
  conditions: string;
  prohibition_reason: string;
  status: string;
  expires_at: unknown;
  rereview_reason: string;
  decided_at: unknown;
  requested_by: string | null;
};

type QualificationRow = {
  id: string;
  developer_id: string;
  developer_name: string;
  manager_id: string;
  manager_name: string;
  status: string;
  expires_at: unknown;
  granted_at: unknown;
  suspended_at: unknown;
  suspend_reason: string;
  note: string;
  conflict_of_interest: boolean;
  cla_signing_authority: boolean;
  account_usage_confirmed: boolean;
  lock_version: number;
  renewed_from: string | null;
  scopes: unknown;
  review_notes: string;
  approver_name: string | null;
};

type NoteRow = {
  id: string;
  developer_id: string;
  developer_name: string;
  project_id: string;
  project_name: string;
  repo_url: string;
  content: string;
  status: string;
  fallback_application_id: string | null;
  fallback_reason: string;
  spot_check_target: boolean;
  out_of_scope: boolean;
  lock_version: number;
  contributed_at: unknown;
  change_url: string;
  change_category: string;
};

export function normalizeRepoUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "").toLowerCase();
}

function atTokyoNoon(isoDate: string): string {
  return `${isoDate}T03:00:00.000Z`;
}

function asDate(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value);
  if (text.length < 10) return null;
  return text.slice(0, 10);
}

function assertUuid(id: string): void {
  if (!UUID_RE.test(id)) throw new AppError("対象が見つかりません", 404, "not_found");
}

function qualificationWorkflow(): WorkflowFile {
  const found = loadAllWorkflows().find((item) => item.applicationType === "qualification");
  if (!found) throw new AppError("資格の定義がありません", 500, "workflow_missing");
  return found;
}

function qualificationPolicy(settings: StoredSettings): Policy {
  return { managerRequired: settings.prereview.qualificationManagerConsent, legalRequired: false };
}

function effectiveProjectStatus(status: string, expiresAt: unknown, today: string): string {
  if (status !== "approved") return status;
  const expires = asDate(expiresAt);
  if (expires && expires < today) return "rereview";
  return status;
}

function effectiveQualificationStatus(row: Pick<QualificationRow, "status" | "expires_at" | "suspended_at">, today: string): string {
  if (row.status !== "qualified") return row.status;
  if (row.suspended_at) return "suspended";
  const expires = asDate(row.expires_at);
  if (expires && expires < today) return "expired";
  return row.status;
}

function projectView(row: ProjectRow, today: string, insight: import("./insight").InsightSnapshot | null = null): ProjectView {
  const effective = effectiveProjectStatus(row.status, row.expires_at, today);
  const expired = row.status === "approved" && effective === "rereview";
  return {
    id: row.id,
    name: row.name,
    repoUrl: row.repo_url,
    tier: row.tier,
    tierLabel: TIER_LABEL[row.tier] ?? row.tier,
    status: row.status,
    effectiveStatus: effective,
    statusLabel: PROJECT_STATUS_LABEL[effective] ?? effective,
    conditions: row.conditions,
    prohibitionReason: row.prohibition_reason,
    expiresOn: asDate(row.expires_at),
    rereviewReason: row.rereview_reason || (expired ? "有効期限が切れました" : ""),
    decidedAt: row.decided_at ? asIso(row.decided_at) : null,
    requestedBy: row.requested_by,
    warnings: insight?.warnings ?? [],
    insight: insight
      ? {
          fetchedAt: insight.fetchedAt,
          score: insight.score,
          license: insight.license,
          licenseNote: insight.licenseNote,
          lastActivityAt: insight.lastActivityAt,
          inactivityDays: insight.inactivityDays,
          vulnerabilities: insight.vulnerabilities,
          warnings: insight.warnings,
        }
      : null,
  };
}

function qualificationView(row: QualificationRow, today: string): QualificationView {
  const effective = effectiveQualificationStatus(row, today);
  return {
    id: row.id,
    developerId: row.developer_id,
    developerName: row.developer_name,
    managerId: row.manager_id,
    managerName: chosenManager(row.developer_id, row.manager_id) ? row.manager_name : "",
    status: row.status,
    effectiveStatus: effective,
    statusLabel: QUALIFICATION_STATUS_LABEL[effective] ?? effective,
    expiresOn: asDate(row.expires_at),
    suspendedAt: row.suspended_at ? asIso(row.suspended_at) : null,
    suspendReason: row.suspend_reason,
    grantedAt: row.granted_at ? asIso(row.granted_at) : null,
    note: row.note,
    conflictOfInterest: Boolean(row.conflict_of_interest),
    claSigningAuthority: Boolean(row.cla_signing_authority),
    accountUsageConfirmed: Boolean(row.account_usage_confirmed),
    lockVersion: Number(row.lock_version),
    renewedFrom: row.renewed_from,
    scopes: [],
    reviewNotes: row.review_notes ?? "",
    approverName: row.approver_name || "",
    accounts: [],
    trainingState: "missing",
    trainingExpiresOn: null,
  };
}

async function withProfiles(views: QualificationView[]): Promise<QualificationView[]> {
  const { accountsFor, readScopes, trainingFor } = await import("./qualification-profile");
  const accounts = await accountsFor(views.map((item) => item.id));
  const training = await trainingFor([...new Set(views.map((item) => item.developerId))]);
  const scopeRows = views.length
    ? await sql<{ id: string; scopes: unknown }>("select id, scopes from qualifications where id = any($1::uuid[])", [views.map((item) => item.id)])
    : [];
  const scopes = new Map(scopeRows.map((row) => [row.id, readScopes(row.scopes)]));
  return views.map((item) => {
    const record = training.get(item.developerId);
    return {
      ...item,
      scopes: scopes.get(item.id) ?? [],
      accounts: accounts.get(item.id) ?? [],
      trainingState: record?.state ?? "missing",
      trainingExpiresOn: record?.expiresOn ?? null,
    };
  });
}

function noteView(row: NoteRow): NoteView {
  return {
    id: row.id,
    developerId: row.developer_id,
    developerName: row.developer_name,
    projectId: row.project_id,
    projectName: row.project_name,
    repoUrl: row.repo_url,
    content: row.content,
    status: row.status,
    statusLabel: NOTE_STATUS_LABEL[row.status] ?? row.status,
    fallbackApplicationId: row.fallback_application_id,
    fallbackReason: row.fallback_reason,
    spotCheckTarget: Boolean(row.spot_check_target),
    outOfScope: Boolean(row.out_of_scope),
    lockVersion: Number(row.lock_version),
    contributedOn: asDate(row.contributed_at),
    changeUrl: row.change_url ?? "",
    changeCategory: row.change_category ?? "",
  };
}

const PROJECT_COLUMNS = `id, name, repo_url, tier, conditions, prohibition_reason, status, expires_at, rereview_reason, decided_at, requested_by`;

function canSeeProject(actor: Actor, row: { status: string; requested_by: string | null }, effectiveStatus: string): boolean {
  if (can(actor, "project.manage")) return true;
  if (can(actor, "insight.manage")) return row.status !== "excluded";
  if (!can(actor, "project.read")) return false;
  if (effectiveStatus === "approved" || effectiveStatus === "rereview") return true;
  return row.status === "candidate" && row.requested_by === actor.id;
}

export async function registerProject(input: {
  actor: Actor;
  name: string;
  repoUrl: string;
  conditions?: string;
}): Promise<{ id: string }> {
  requireCapability(input.actor, "project.create", "プロジェクトの登録を申請する権限がありません");
  const name = input.name.trim();
  const repoUrl = normalizeRepoUrl(input.repoUrl);
  if (!name || name.length > 120) throw new AppError("プロジェクト名を入力してください", 400, "validation");
  if (!safeHttpUrl(repoUrl)) throw new AppError("リポジトリURLを入力してください", 400, "validation");
  const id = randomUUID();
  try {
    await withTransaction(async (tx) => {
      await tx.query(
        `insert into projects (id, name, repo_url, tier, conditions, status, requested_by)
         values ($1, $2, $3, 'unset', $4, 'candidate', $5)`,
        [id, name, repoUrl, (input.conditions ?? "").trim(), input.actor.id],
      );
      await appendAudit(tx, {
        entityType: "project",
        entityId: id,
        actorUserId: input.actor.id,
        action: "create",
        toStatus: "candidate",
        payload: { name, repoUrl },
      });
    });
  } catch (error) {
    const text = String(error);
    if (text.includes("projects_repo_url_key") || text.includes("duplicate key") || text.includes("UNIQUE constraint failed")) {
      throw new AppError("同じリポジトリは登録済みです", 409, "conflict");
    }
    throw error;
  }
  if (!can(input.actor, "project.manage")) {
    await safeNotify({
      capability: "project.manage",
      title: "プロジェクト登録の申請",
      body: `${name} の登録申請が届きました。`,
      href: `/projects/${id}`,
    });
  }
  return { id };
}

export async function decideProjectTier(input: {
  actor: Actor;
  projectId: string;
  tier: ProjectTier;
  conditions?: string;
  prohibitionReason?: string;
}): Promise<ProjectView> {
  requireCapability(input.actor, "project.manage", "プロジェクトを審査する権限がありません");
  if (!TIERS.includes(input.tier)) throw new AppError("ティアが不正です", 400, "validation");
  const reason = (input.prohibitionReason ?? "").trim();
  if (input.tier === "prohibited" && !reason) throw new AppError("禁止の理由を記入してください", 400, "validation");
  const settings = await getSettings();
  const today = tokyoToday();
  const expiresOn = addMonths(today, settings.prereview.projectValidityMonths);
  const view = await withTransaction(async (tx) => {
    const rows = await tx.query<ProjectRow>(
      `update projects
       set tier = $2, conditions = $3, prohibition_reason = $4, status = 'approved',
           decided_by = $5, decided_at = now(), expires_at = $6, rereview_reason = ''
       where id = $1
       returning ${PROJECT_COLUMNS}`,
      [input.projectId, input.tier, (input.conditions ?? "").trim(), input.tier === "prohibited" ? reason : "", input.actor.id, atTokyoNoon(expiresOn)],
    );
    const row = rows[0];
    if (!row) throw new AppError("プロジェクトが見つかりません", 404, "not_found");
    await appendAudit(tx, {
      entityType: "project",
      entityId: row.id,
      actorUserId: input.actor.id,
      action: "decide",
      toStatus: "approved",
      payload: { tier: input.tier, expiresOn },
    });
    await recordDomainEvent(tx, "ProjectTierDecided", { projectId: row.id, tier: input.tier, expiresOn });
    return projectView(row, today);
  });
  return view;
}

export async function markProjectForRereview(input: { actor: Actor; projectId: string; reason: string }): Promise<ProjectView> {
  requireCapability(input.actor, "project.manage", "プロジェクトを審査する権限がありません");
  const reason = input.reason.trim();
  if (!reason) throw new AppError("再審査の理由を記入してください", 400, "comment_required");
  const today = tokyoToday();
  const view = await withTransaction(async (tx) => {
    const rows = await tx.query<ProjectRow>(
      `update projects set status = 'rereview', rereview_reason = $2
       where id = $1 and status in ('approved', 'rereview')
       returning ${PROJECT_COLUMNS}`,
      [input.projectId, reason],
    );
    const row = rows[0];
    if (!row) throw new AppError("審査済みのプロジェクトだけ再審査にできます", 409, "invalid_transition");
    await appendAudit(tx, {
      entityType: "project",
      entityId: row.id,
      actorUserId: input.actor.id,
      action: "rereview",
      fromStatus: "approved",
      toStatus: "rereview",
      comment: reason,
    });
    await recordDomainEvent(tx, "ProjectMarkedForRereview", { projectId: row.id, reason });
    return projectView(row, today);
  });
  await safeNotify({ capability: "project.manage", title: "再審査のお願い", body: `${view.name}: ${reason}`, href: `/projects/${view.id}` });
  return view;
}

export async function excludeProject(input: { actor: Actor; projectId: string }): Promise<ProjectView> {
  requireCapability(input.actor, "project.manage", "プロジェクトを審査する権限がありません");
  const today = tokyoToday();
  return withTransaction(async (tx) => {
    const rows = await tx.query<ProjectRow>(
      `update projects set status = 'excluded'
       where id = $1 and status in ('approved', 'rereview')
       returning ${PROJECT_COLUMNS}`,
      [input.projectId],
    );
    const row = rows[0];
    if (!row) throw new AppError("このプロジェクトは除外できません", 409, "invalid_transition");
    await appendAudit(tx, {
      entityType: "project",
      entityId: row.id,
      actorUserId: input.actor.id,
      action: "exclude",
      toStatus: "excluded",
    });
    return projectView(row, today);
  });
}

export async function listProjects(actor: Actor): Promise<ProjectView[]> {
  const today = tokyoToday();
  const where = can(actor, "project.manage") ? "" : "where status <> 'excluded'";
  const rows = await sql<ProjectRow>(`select ${PROJECT_COLUMNS} from projects ${where} order by name`);
  const { latestInsights } = await import("./insight");
  const insights = await latestInsights();
  return rows
    .map((row) => ({ row, view: projectView(row, today, insights.get(row.id) ?? null) }))
    .filter(({ row, view }) => canSeeProject(actor, row, view.effectiveStatus))
    .map(({ view }) => view);
}

export async function getProject(actor: Actor, id: string): Promise<ProjectView> {
  assertUuid(id);
  const today = tokyoToday();
  const rows = await sql<ProjectRow>(`select ${PROJECT_COLUMNS} from projects where id = $1`, [id]);
  const row = rows[0];
  if (!row) throw new AppError("プロジェクトが見つかりません", 404, "not_found");
  const view = projectView(row, today, await latestInsight(id));
  if (!canSeeProject(actor, row, view.effectiveStatus)) {
    throw new AppError("プロジェクトが見つかりません", 404, "not_found");
  }
  return view;
}

export async function getProjectReview(projectId: string): Promise<ProjectView> {
  assertUuid(projectId);
  const today = tokyoToday();
  const rows = await sql<ProjectRow>(`select ${PROJECT_COLUMNS} from projects where id = $1`, [projectId]);
  const row = rows[0];
  if (!row) throw new AppError("プロジェクトが見つかりません", 404, "not_found");
  return projectView(row, today, await latestInsight(projectId));
}

const QUALIFICATION_SELECT = `q.id, q.developer_id, du.name as developer_name, q.manager_id, mu.name as manager_name,
  q.status, q.expires_at, q.suspended_at, q.suspend_reason, q.granted_at, q.note, q.conflict_of_interest, q.cla_signing_authority,
  q.account_usage_confirmed, q.lock_version, q.renewed_from, q.scopes, q.review_notes, gu.name as approver_name`;

export async function listWaitingQualifications(actor: Actor): Promise<QualificationView[]> {
  const settings = await getSettings();
  return (await listQualifications(actor)).filter((item) => qualificationChoices(actor, item, settings).some(({ action }) => action === "approve"));
}

export async function qualifiedUserIds(): Promise<ReadonlySet<string>> {
  if (!moduleEnabled("requests")) return new Set();
  const rows = await sql<{ developer_id: string }>(`select distinct developer_id from qualifications where ${validOn("$1")}`, [tokyoToday()]);
  return new Set(rows.map((row) => row.developer_id));
}

function canSeeQualification(actor: Actor, row: { developer_id: string; manager_id: string }): boolean {
  if (seesAllQualifications(actor.capabilities)) return true;
  return actor.id === row.developer_id || actor.id === row.manager_id;
}

export async function listQualifications(actor: Actor): Promise<QualificationView[]> {
  const today = tokyoToday();
  const params: unknown[] = [];
  let where = "";
  if (!seesAllQualifications(actor.capabilities)) {
    params.push(actor.id);
    where = "where q.developer_id = $1 or q.manager_id = $1";
  }
  const rows = await sql<QualificationRow>(
    `select ${QUALIFICATION_SELECT}
     from qualifications q
     join users du on du.id = q.developer_id
     join users mu on mu.id = q.manager_id
     left join users gu on gu.id = q.granted_by
     ${where}
     order by q.created_at desc`,
    params,
  );
  const views = await withProfiles(rows.map((row) => qualificationView(row, today)));
  return views;
}

export async function getQualificationRecord(actor: Actor, id: string): Promise<QualificationView> {
  assertUuid(id);
  const today = tokyoToday();
  const rows = await sql<QualificationRow>(
    `select ${QUALIFICATION_SELECT}
     from qualifications q
     join users du on du.id = q.developer_id
     join users mu on mu.id = q.manager_id
     left join users gu on gu.id = q.granted_by
     where q.id = $1`,
    [id],
  );
  const row = rows[0];
  if (!row || !canSeeQualification(actor, row)) throw new AppError("資格が見つかりません", 404, "not_found");
  return (await withProfiles([qualificationView(row, today)]))[0];
}

export function qualificationChoices(
  actor: Actor,
  view: QualificationView,
  settings: StoredSettings,
): { action: WorkflowAction; label: string; comment: boolean }[] {
  const labels: Record<string, string> = {
    submit: "提出する",
    send_back: "差し戻す",
    reject: "却下する",
    approve: view.status === "manager_consent" ? "同意する" : "付与する",
  };
  return availableTransitions(qualificationWorkflow(), view.status, qualificationPolicy(settings))
    .filter((item) => actorAllows(actor, { applicantId: view.developerId, managerId: view.managerId }, item))
    .filter((item) => item.action === "submit" || settings.demoMode || actor.id !== view.developerId)
    .map((item) => ({ action: item.action, label: labels[item.action] ?? item.action, comment: item.comment === "required" }));
}

export async function getQualification(developerId: string): Promise<QualificationView | null> {
  const today = tokyoToday();
  const rows = await sql<QualificationRow>(
    `select ${QUALIFICATION_SELECT}
     from qualifications q
     join users du on du.id = q.developer_id
     join users mu on mu.id = q.manager_id
     left join users gu on gu.id = q.granted_by
     where q.developer_id = $1
     order by q.created_at desc`,
    [developerId],
  );
  const views = await withProfiles(rows.map((row) => qualificationView(row, today)));
  return views.find((item) => item.effectiveStatus === "qualified") ?? views[0] ?? null;
}

async function validQualification(tx: Queryable, developerId: string, today: string): Promise<QualificationRow | null> {
  const rows = await tx.query<QualificationRow>(
    `select ${QUALIFICATION_SELECT}
     from qualifications q
     join users du on du.id = q.developer_id
     join users mu on mu.id = q.manager_id
     left join users gu on gu.id = q.granted_by
     where q.id in (select id from qualifications where developer_id = $1 and ${validOn("$2")})
     order by q.expires_at desc
     limit 1`,
    [developerId, today],
  );
  return rows[0] ?? null;
}

export async function applyQualification(input: {
  actor: Actor;
  note?: string;
  conflictOfInterest?: boolean;
  claSigningAuthority?: boolean;
  accountUsageConfirmed?: boolean;
  scopes?: unknown;
  accounts?: unknown;
  managerId?: string | null;
}): Promise<{ id: string; status: string; lockVersion: number; warning: string | null }> {
  requireCapability(input.actor, "qualification.apply", "資格を申請する権限がありません");
  const settings = await getSettings();
  const managerId = await managerToStore({ query: sql }, input.actor, input.managerId, "qualification.review.manager");
  const id = randomUUID();
  const outcome = await withTransaction(async (tx) => {
    await assertCourseRecord(tx, input.actor.id, settings);
    const { normalizeAccounts, normalizeScopes, replaceAccounts } = await import("./qualification-profile");
    const scopes = input.scopes === undefined ? [] : normalizeScopes(input.scopes);
    const accounts = normalizeAccounts(input.accounts);
    await tx.query(
      `insert into qualifications (
        id, developer_id, status, manager_id, note, conflict_of_interest, cla_signing_authority, account_usage_confirmed, scopes
      ) values ($1, $2, 'draft', $3, $4, $5, $6, $7, $8::text[])`,
      [
        id,
        input.actor.id,
        managerId,
        (input.note ?? "").trim(),
        input.conflictOfInterest === true,
        input.claSigningAuthority === true,
        input.accountUsageConfirmed === true,
        scopes,
      ],
    );
    await replaceAccounts(tx, id, accounts);
    return transitionQualificationInTx(tx, {
      actor: input.actor,
      qualificationId: id,
      action: "submit",
      comment: "",
      lockVersion: 1,
      settings,
    });
  });
  for (const notice of outcome.notices) await safeNotify(notice);
  return { id, status: outcome.status, lockVersion: outcome.lockVersion, warning: outcome.warning };
}

export async function transitionQualification(input: {
  actor: Actor;
  qualificationId: string;
  action: WorkflowAction;
  comment?: string;
  lockVersion: number;
}): Promise<{ status: string; lockVersion: number; warning: string | null }> {
  const settings = await getSettings();
  const outcome = await withTransaction((tx) => transitionQualificationInTx(tx, { ...input, settings }));
  for (const notice of outcome.notices) await safeNotify(notice);
  return { status: outcome.status, lockVersion: outcome.lockVersion, warning: outcome.warning };
}

export async function renewQualification(input: {
  actor: Actor;
  qualificationId: string;
  managerId?: string | null;
}): Promise<{ id: string; status: string; lockVersion: number }> {
  requireCapability(input.actor, "qualification.apply", "資格を申請する権限がありません");
  assertUuid(input.qualificationId);
  const settings = await getSettings();
  const today = tokyoToday();
  const outcome = await withTransaction(async (tx) => {
    const rows = await tx.query<QualificationRow>(
      `select ${QUALIFICATION_SELECT}
     from qualifications q
     join users du on du.id = q.developer_id
     join users mu on mu.id = q.manager_id
     left join users gu on gu.id = q.granted_by
     where q.id = $1
     for update of q`,
      [input.qualificationId],
    );
    const current = rows[0];
    if (!current) throw new AppError("資格が見つかりません", 404, "not_found");
    if (current.developer_id !== input.actor.id) throw new AppError("自分の資格だけ更新できます", 403, "forbidden");
    if (effectiveQualificationStatus(current, today) !== "expired") {
      throw new AppError("期限が切れてから更新できます", 409, "invalid_transition");
    }
    const training = await assertCourseRecord(tx, input.actor.id, settings);
    const id = randomUUID();
    const next = settings.prereview.qualificationManagerConsent ? "manager_consent" : "ospo_review";
    const managerId = await managerToStore(
      tx,
      { id: current.developer_id, managerId: current.manager_id },
      input.managerId,
      "qualification.review.manager",
    );
    if (next === "manager_consent") {
      await assertManagerAvailable(tx, current.developer_id, managerId, "qualification.review.manager");
    }
    await tx.query(
      `insert into qualifications (
        id, developer_id, status, manager_id, note, conflict_of_interest, cla_signing_authority,
        account_usage_confirmed, training_checked_at, renewed_from
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,now(),$9)`,
      [
        id,
        current.developer_id,
        next,
        managerId,
        current.note,
        current.conflict_of_interest,
        current.cla_signing_authority,
        current.account_usage_confirmed,
        current.id,
      ],
    );
    await appendAudit(tx, {
      entityType: "qualification",
      entityId: id,
      actorUserId: input.actor.id,
      action: "renew",
      toStatus: next,
      payload: { renewedFrom: current.id, trainingExpiresOn: training.expiresOn },
    });
    await recordDomainEvent(tx, "QualificationSubmitted", { qualificationId: id, renewedFrom: current.id });
    const notices = noticesFor(next, {
      id,
      developer_id: current.developer_id,
      developer_name: current.developer_name,
      manager_id: managerId,
    });
    return { id, status: next, lockVersion: 1, notices };
  });
  for (const notice of outcome.notices) await safeNotify(notice);
  return { id: outcome.id, status: outcome.status, lockVersion: outcome.lockVersion };
}

async function transitionQualificationInTx(
  tx: Queryable,
  input: {
    actor: Actor;
    qualificationId: string;
    action: WorkflowAction;
    comment?: string;
    lockVersion: number;
    settings: StoredSettings;
  },
): Promise<{ status: string; lockVersion: number; warning: string | null; notices: NotifyEvent[] }> {
  const rows = await tx.query<QualificationRow>(
    `select ${QUALIFICATION_SELECT}
     from qualifications q
     join users du on du.id = q.developer_id
     join users mu on mu.id = q.manager_id
     left join users gu on gu.id = q.granted_by
     where q.id = $1
     for update of q`,
    [input.qualificationId],
  );
  const row = rows[0];
  if (!row) throw new AppError("資格が見つかりません", 404, "not_found");
  if (Number(row.lock_version) !== input.lockVersion) {
    throw new AppError("この資格はすでに更新されています。最新の内容を確認してください", 409, "conflict");
  }
  const policy = qualificationPolicy(input.settings);
  const transition = findTransition(qualificationWorkflow(), row.status, input.action, policy);
  const ref = { applicantId: row.developer_id, managerId: row.manager_id };
  if (!actorAllows(input.actor, ref, transition)) throw new AppError("この操作をする権限がありません", 403, "forbidden");
  const duty = selfApproval(input.actor, ref, input.action, input.settings.demoMode);
  if (duty === "block") throw new AppError("自分の申請は承認できません", 403, "forbidden");
  const comment = (input.comment ?? "").trim();
  if (transition.comment === "required" && !comment) throw new AppError("コメントを記入してください", 400, "comment_required");
  const today = tokyoToday();
  let trainingExpires: string | null = null;
  if (input.action === "submit") {
    const training = await assertCourseRecord(tx, row.developer_id, input.settings);
    if (policy.managerRequired) await assertManagerAvailable(tx, row.developer_id, row.manager_id, "qualification.review.manager");
    trainingExpires = training.expiresOn;
  }
  let expiresOn: string | null = null;
  if (transition.to === "qualified") {
    const training = await assertCourseRecord(tx, row.developer_id, input.settings);
    const grantUntil = addMonths(today, input.settings.prereview.qualificationValidityMonths);
    expiresOn = training.expiresOn && training.expiresOn < grantUntil ? training.expiresOn : grantUntil;
  }
  const updated = await tx.query<{ lock_version: number }>(
    `update qualifications set
       status = $2,
       lock_version = lock_version + 1,
       updated_at = now(),
       training_checked_at = case when $3 then now() else training_checked_at end,
       manager_consent_at = case when $4 then now() else manager_consent_at end,
       granted_at = case when $5 then now() else granted_at end,
       expires_at = case when $6::timestamptz is not null then $6::timestamptz else expires_at end,
       granted_by = case when $5 then $8 else granted_by end,
       review_notes = case when $5 and $9 <> '' then $9 else review_notes end
     where id = $1 and lock_version = $7
     returning lock_version`,
    [
      row.id,
      transition.to,
      input.action === "submit",
      row.status === "manager_consent" && input.action === "approve",
      transition.to === "qualified",
      expiresOn ? atTokyoNoon(expiresOn) : null,
      row.lock_version,
      input.actor.id,
      comment,
    ],
  );
  if (!updated[0]) throw new AppError("この資格はすでに更新されています。最新の内容を確認してください", 409, "conflict");
  await appendAudit(tx, {
    entityType: "qualification",
    entityId: row.id,
    actorUserId: input.actor.id,
    action: input.action,
    fromStatus: row.status,
    toStatus: transition.to,
    comment,
    payload: { expiresOn, trainingExpires },
  });
  if (input.action === "submit") await recordDomainEvent(tx, "QualificationSubmitted", { qualificationId: row.id });
  if (transition.to === "qualified") await recordDomainEvent(tx, "QualificationGranted", { qualificationId: row.id, expiresOn });
  return {
    status: transition.to,
    lockVersion: Number(updated[0].lock_version),
    warning: duty === "warn" ? SELF_APPROVAL_WARNING : null,
    notices: noticesFor(transition.to, row, input.action),
  };
}

function noticesFor(
  status: string,
  row: { id: string; developer_id: string; developer_name: string; manager_id: string },
  action?: string,
): NotifyEvent[] {
  const href = `/qualifications/${row.id}`;
  if (status === "manager_consent") {
    return [{ userId: row.manager_id, title: "資格の同意のお願い", body: row.developer_name, href }];
  }
  if (status === "ospo_review") {
    return [{ capability: "qualification.review.ospo", title: "資格確認のお願い", body: row.developer_name, href }];
  }
  if (status === "qualified") {
    return [{ userId: row.developer_id, title: "資格が付与されました", body: row.developer_name, href }];
  }
  if (status === "returned" || action === "send_back") {
    return [{ userId: row.developer_id, title: "資格が差し戻されました", body: row.developer_name, href }];
  }
  return [];
}

export type FastRouteDecision = {
  eligible: boolean;
  outcome: "notify" | "convert" | "reject";
  reasons: string[];
  code: string;
};

export async function checkFastRouteEligibility(input: {
  developerId: string;
  projectId: string;
  outOfScope: boolean;
}): Promise<FastRouteDecision> {
  const settings = await getSettings();
  return withTransaction(async (tx) => judgeFastRoute(tx, input, settings, tokyoToday()));
}

async function judgeFastRoute(
  tx: Queryable,
  input: { developerId: string; projectId: string; outOfScope: boolean },
  settings: StoredSettings,
  today: string,
): Promise<FastRouteDecision> {
  if (!settings.prereview.fastRouteEnabled) {
    return {
      eligible: false,
      outcome: "reject",
      reasons: ["届け出は使えません。貢献申請を作成してください。"],
      code: "fast_route_disabled",
    };
  }
  const projects = await tx.query<ProjectRow>(`select ${PROJECT_COLUMNS} from projects where id = $1`, [input.projectId]);
  const project = projects[0];
  if (!project) throw new AppError("プロジェクトが見つかりません", 404, "not_found");
  const effective = effectiveProjectStatus(project.status, project.expires_at, today);
  if (project.tier === "prohibited") {
    const reason = project.prohibition_reason.trim() || "このプロジェクトへの貢献は禁止されています。";
    return { eligible: false, outcome: "reject", reasons: [reason], code: "contribution_prohibited" };
  }
  const qualification = await validQualification(tx, input.developerId, today);
  const reasons: string[] = [];
  if (effective === "rereview") reasons.push("再審査中のため、通常の貢献申請が必要です。");
  if (effective === "candidate" || effective === "excluded" || project.tier === "unset") reasons.push("審査が有効ではありません。");
  if (project.tier === "individual") reasons.push("個別の申請が必要です。");
  if ((project.tier === "preapproved" || project.tier === "conditional") && input.outOfScope) {
    reasons.push("範囲外の変更のため、通常の貢献申請が必要です。");
  }
  if (!qualification) reasons.push("有効な資格がありません。");
  const fastTier = project.tier === "preapproved" || (project.tier === "conditional" && !input.outOfScope);
  if (reasons.length === 0 && fastTier && effective === "approved") {
    return { eligible: true, outcome: "notify", reasons: [], code: "ok" };
  }
  if (effective === "candidate" || effective === "excluded" || project.tier === "unset") {
    return { eligible: false, outcome: "reject", reasons, code: "not_eligible" };
  }
  return { eligible: false, outcome: "convert", reasons, code: "fallback" };
}

function spotCheckTarget(id: string, rate: number): boolean {
  if (rate <= 0) return false;
  if (rate >= 1) return true;
  const value = parseInt(createHash("sha256").update(id).digest("hex").slice(0, 8), 16) / 0xffffffff;
  return value < rate;
}

export async function submitContributionNote(input: {
  actor: Actor;
  projectId: string;
  content: string;
  outOfScope?: boolean;
  contributedOn?: string;
  changeUrl?: string;
  changeCategory?: string;
}): Promise<NoteView> {
  requireCapability(input.actor, "note.create", "届け出を作成する権限がありません");
  assertUuid(input.projectId);
  const content = input.content.trim();
  if (!content || content.length > 4000) throw new AppError("内容を入力してください", 400, "validation");
  const settings = await getSettings();
  const today = tokyoToday();
  const contributedOn = input.contributedOn?.trim() || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(contributedOn)) throw new AppError("日付が不正です", 400, "validation");
  const year = currentFiscalYear(new Date(), settings.fiscalYearStartMonth);
  const noteId = randomUUID();
  const decision = await withTransaction((tx) =>
    judgeFastRoute(tx, { developerId: input.actor.id, projectId: input.projectId, outOfScope: input.outOfScope === true }, settings, today),
  );
  if (decision.outcome === "reject") {
    throw new AppError(decision.reasons[0] ?? "届け出できません", 400, decision.code);
  }
  const projects = await sql<ProjectRow>(`select ${PROJECT_COLUMNS} from projects where id = $1`, [input.projectId]);
  const project = projects[0];
  if (!project) throw new AppError("プロジェクトが見つかりません", 404, "not_found");
  const qualification = await sql<{ id: string }>(
    `select id from qualifications
     where developer_id = $1 and ${validOn("$2")}
     order by expires_at desc limit 1`,
    [input.actor.id, today],
  );
  let fallbackId: string | null = null;
  let status = "notified";
  const reason = decision.reasons.join("");
  if (decision.outcome === "convert") {
    status = "converted";
    const created = await createApplication({
      actor: input.actor,
      type: "contribution",
      fiscalYear: year,
      submit: false,
      data: {
        title: content.slice(0, 120),
        projectName: project.name,
        repositoryUrl: project.repo_url,
        contributionType: "other",
        description: content,
        purpose: "届け出の条件を満たさないため、通常の貢献申請に切り替えました。",
        claDcoConfirmed: false,
        confidentialClear: false,
      },
    });
    fallbackId = created.id;
  }
  const spot = status === "notified" && spotCheckTarget(noteId, settings.prereview.spotCheckRate);
  const view = await withTransaction(async (tx) => {
    await tx.query(
      `insert into contribution_notifications (
        id, developer_id, project_id, qualification_id, content, contributed_at, status, eligibility,
        spot_check_target, fallback_application_id, fallback_reason, fiscal_year, out_of_scope, change_url, change_category
      ) values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14,$15)`,
      [
        noteId,
        input.actor.id,
        project.id,
        qualification[0]?.id ?? null,
        content,
        contributedOn,
        status,
        JSON.stringify({ eligible: decision.eligible, reasons: decision.reasons }),
        spot,
        fallbackId,
        reason,
        year,
        input.outOfScope === true,
        safeChangeUrl(input.changeUrl),
        (input.changeCategory ?? "").trim().slice(0, 40),
      ],
    );
    await appendAudit(tx, {
      entityType: "contribution_note",
      entityId: noteId,
      actorUserId: input.actor.id,
      action: status === "converted" ? "convert" : "submit",
      toStatus: status,
      payload: { projectId: project.id, reasons: decision.reasons, fallbackApplicationId: fallbackId },
    });
    await recordDomainEvent(
      tx,
      status === "converted" ? "ContributionNoteConverted" : "ContributionNoteSubmitted",
      { noteId, projectId: project.id, applicationId: fallbackId, reasons: decision.reasons },
    );
    const rows = await tx.query<NoteRow>(`${NOTE_SELECT} where n.id = $1`, [noteId]);
    return noteView(rows[0]);
  });
  return view;
}

const NOTE_SELECT = `select n.id, n.developer_id, du.name as developer_name, n.project_id, p.name as project_name,
  p.repo_url, n.content, n.status, n.fallback_application_id, n.fallback_reason, n.spot_check_target,
  n.out_of_scope, n.lock_version, n.contributed_at, n.change_url, n.change_category
  from contribution_notifications n
  join users du on du.id = n.developer_id
  join projects p on p.id = n.project_id`;

function canSeeNote(actor: Actor, developerId: string): boolean {
  if (can(actor, "note.manage")) return true;
  return actor.id === developerId;
}

export async function listNotes(actor: Actor): Promise<NoteView[]> {
  const params: unknown[] = [];
  let where = "";
  if (!can(actor, "note.manage")) {
    params.push(actor.id);
    where = "where n.developer_id = $1";
  }
  const rows = await sql<NoteRow>(`${NOTE_SELECT} ${where} order by n.created_at desc`, params);
  return rows.map(noteView);
}

export async function getNote(actor: Actor, id: string): Promise<NoteView> {
  assertUuid(id);
  const rows = await sql<NoteRow>(`${NOTE_SELECT} where n.id = $1`, [id]);
  const row = rows[0];
  if (!row || !canSeeNote(actor, row.developer_id)) throw new AppError("届け出が見つかりません", 404, "not_found");
  return noteView(row);
}

export async function recordContributionNote(input: { actor: Actor; noteId: string; lockVersion: number }): Promise<NoteView> {
  requireCapability(input.actor, "note.manage", "届け出を処理する権限がありません");
  return changeNote(input, "recorded");
}

export async function convertContributionNote(input: { actor: Actor; noteId: string; lockVersion: number }): Promise<NoteView> {
  requireCapability(input.actor, "note.manage", "届け出を処理する権限がありません");
  assertUuid(input.noteId);
  const existing = await sql<NoteRow>(`${NOTE_SELECT} where n.id = $1`, [input.noteId]);
  const row = existing[0];
  if (!row) throw new AppError("届け出が見つかりません", 404, "not_found");
  if (row.status === "converted" && row.fallback_application_id) return noteView(row);
  if (row.status !== "notified" && row.status !== "recorded") {
    throw new AppError("この届け出は切り替えできません", 409, "invalid_transition");
  }
  if (Number(row.lock_version) !== input.lockVersion) {
    throw new AppError("この届け出はすでに更新されています。最新の内容を確認してください", 409, "conflict");
  }
  const settings = await getSettings();
  const year = currentFiscalYear(new Date(), settings.fiscalYearStartMonth);
  const applicant = await applicantRef(row.developer_id);
  const reason = "OSPO が通常の貢献申請に切り替えました。";
  const created = await createApplication({
    actor: input.actor,
    applicant,
    type: "contribution",
    fiscalYear: year,
    submit: false,
    data: {
      title: row.content.slice(0, 120),
      projectName: row.project_name,
      repositoryUrl: row.repo_url,
      contributionType: "other",
      description: row.content,
      purpose: reason,
      claDcoConfirmed: false,
      confidentialClear: false,
    },
  });
  return withTransaction(async (tx) => {
    const updated = await tx.query<{ id: string }>(
      `update contribution_notifications
       set status = 'converted', fallback_application_id = $2, fallback_reason = $3, lock_version = lock_version + 1
       where id = $1 and lock_version = $4 and status in ('notified', 'recorded')
       returning id`,
      [row.id, created.id, reason, input.lockVersion],
    );
    if (!updated[0]) throw new AppError("この届け出はすでに更新されています。最新の内容を確認してください", 409, "conflict");
    await appendAudit(tx, {
      entityType: "contribution_note",
      entityId: row.id,
      actorUserId: input.actor.id,
      action: "convert",
      fromStatus: row.status,
      toStatus: "converted",
      payload: { applicationId: created.id },
    });
    await recordDomainEvent(tx, "ContributionNoteConverted", { noteId: row.id, applicationId: created.id });
    const again = await tx.query<NoteRow>(`${NOTE_SELECT} where n.id = $1`, [row.id]);
    return noteView(again[0]);
  });
}

async function changeNote(input: { actor: Actor; noteId: string; lockVersion: number }, status: "recorded"): Promise<NoteView> {
  assertUuid(input.noteId);
  return withTransaction(async (tx) => {
    const rows = await tx.query<{ id: string; status: string; lock_version: number }>(
      `update contribution_notifications
       set status = $2, lock_version = lock_version + 1
       where id = $1 and status = 'notified' and lock_version = $3
       returning id, status, lock_version`,
      [input.noteId, status, input.lockVersion],
    );
    if (!rows[0]) throw new AppError("この届け出は記録できません", 409, "invalid_transition");
    await appendAudit(tx, {
      entityType: "contribution_note",
      entityId: input.noteId,
      actorUserId: input.actor.id,
      action: "record",
      fromStatus: "notified",
      toStatus: status,
    });
    const again = await tx.query<NoteRow>(`${NOTE_SELECT} where n.id = $1`, [input.noteId]);
    return noteView(again[0]);
  });
}

async function applicantRef(userId: string): Promise<Pick<Actor, "id" | "managerId">> {
  const row = await findUserById(userId);
  if (!row) throw new AppError("申請者が見つかりません", 404, "not_found");
  return { id: row.id, managerId: row.manager_id };
}

export async function assertContributionAllowed(tx: Queryable, data: Record<string, unknown>): Promise<void> {
  const raw = typeof data.repositoryUrl === "string" ? data.repositoryUrl : "";
  const repoUrl = normalizeRepoUrl(raw);
  if (!repoUrl) return;
  const rows = await tx.query<{ tier: string; prohibition_reason: string }>(
    `select tier, prohibition_reason from projects where repo_url = $1`,
    [repoUrl],
  );
  const row = rows[0];
  if (!row || row.tier !== "prohibited") return;
  const reason = row.prohibition_reason.trim() || "このプロジェクトへの貢献は禁止されています。";
  throw new AppError(reason, 400, "contribution_prohibited");
}

export async function seedDemoPrereview(): Promise<void> {
  const existing = await sql<{ n: number }>("select count(*)::int as n from projects");
  if (Number(existing[0]?.n ?? 0) > 0) return;
  const sato = actorOf("sato");
  const tanaka = actorOf("tanaka");
  const suzuki = actorOf("suzuki");
  const queue = await registerProject({ actor: sato, name: "queue-js", repoUrl: "https://example.com/queue-js" });
  await decideProjectTier({ actor: sato, projectId: queue.id, tier: "preapproved" });
  const closed = await registerProject({ actor: sato, name: "closed-oss", repoUrl: "https://example.com/closed-oss" });
  await decideProjectTier({
    actor: sato,
    projectId: closed.id,
    tier: "prohibited",
    prohibitionReason: "社外へのコード提出が禁止されています。",
  });
  const individual = await registerProject({ actor: sato, name: "needs-review", repoUrl: "https://example.com/needs-review" });
  await decideProjectTier({ actor: sato, projectId: individual.id, tier: "individual" });
  const old = await registerProject({ actor: sato, name: "old-tool", repoUrl: "https://example.com/old-tool" });
  await decideProjectTier({ actor: sato, projectId: old.id, tier: "preapproved" });
  await markProjectForRereview({ actor: sato, projectId: old.id, reason: "ライセンスが変わったため、見直しが必要です。" });
  const applied = await applyQualification({ actor: tanaka, accountUsageConfirmed: true, note: "デモの資格" });
  const consented = await transitionQualification({
    actor: suzuki,
    qualificationId: applied.id,
    action: "approve",
    lockVersion: applied.lockVersion,
    comment: "問題ありません",
  });
  await transitionQualification({
    actor: sato,
    qualificationId: applied.id,
    action: "approve",
    lockVersion: consented.lockVersion,
    comment: "",
  });
  await submitContributionNote({
    actor: tanaka,
    projectId: queue.id,
    content: "queue-js に再試行のパッチを出しました。",
    outOfScope: false,
  });
  const { seedDemoInsights } = await import("./insight");
  await seedDemoInsights();
  const { ensureDemoQualificationProfiles } = await import("./qualification-profile");
  await ensureDemoQualificationProfiles();
}

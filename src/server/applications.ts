// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { isAppType, isEventType } from "../shared/app-types";
import { agreementPolicy } from "../shared/notice";
import { ACTION_LABEL, STATUS_LABEL, TYPE_LABEL } from "../shared/labels";
import { REVIEW_STATUSES } from "../shared/navigation";
import type { NoticeCondition, NoticeJudgment, RoutePreview } from "../shared/notice";
import { textOf } from "../shared/text";
import { safeNotify } from "../plugins";
import type { NotifyEvent } from "../plugins/types";
import { appendAudit } from "./audit";
import { can, requireCapability } from "./authorize";
import { loadForm, loadWorkflow, parseWorkflow, type WorkflowFile } from "./config";
import { asIso, sql, withTransaction, type Queryable } from "./db";
import { copiedValues, currentNames, urlsOf } from "../shared/form-values";
import { addedFiles, checkedFiles, laterFields, takesFiles, type AddedFiles } from "./application-files";
import { AppError } from "./errors";
import { requireModule } from "./modules";
import { currentFiscalYear, isFiscalYearLocked } from "./fiscal";
import { diffData, displayValue, normalizeFormData, titleFrom, validateForSubmit } from "./forms";
import { assertManagerAvailable, chosenManager, listManagers, managerToStore, type ManagerOption } from "./managers";
import { getSettings, policyFor } from "./settings";
import type { Actor, AppStatus, AppType, FormSnapshot, Policy, StoredSettings, WorkflowAction } from "./types";
import { assertTrainingAllowsSubmit, describeTraining } from "./training";
import {
  actorAllows,
  availableTransitions,
  findTransition,
  routeSteps,
  routeSummary,
  selfApproval,
  SELF_APPROVAL_WARNING,
  type RouteStep,
} from "./workflow";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function canCreate(actor: Actor): boolean {
  return can(actor, "application.create");
}

export type AppRow = {
  id: string;
  type: AppType;
  title: string;
  applicant_id: string;
  manager_id: string;
  fiscal_year: number;
  status: AppStatus;
  current_version: number;
  lock_version: number;
  policy: Policy | string;
  workflow_snapshot: WorkflowFile | string;
  form_snapshot: FormSnapshot | string;
  created_at: unknown;
  updated_at: unknown;
  renewed_from: string | null;
  source_ticket_id: string | null;
  event_id: string | null;
  applicant_name: string;
  manager_name: string;
};

export type ApplicationListItem = {
  id: string;
  title: string;
  type: AppType;
  typeLabel: string;
  status: AppStatus;
  statusLabel: string;
  fiscalYear: number;
  applicantId: string;
  applicantName: string;
  updatedAt: string;
  notice: { spotCheck: boolean } | null;
};

export type ApplicationDetail = {
  addedFiles: AddedFiles;
  canAddFiles: boolean;
  provisional: boolean;
  project?: Awaited<ReturnType<typeof import("./permits").projectFor>>;
  id: string;
  type: AppType;
  typeLabel: string;
  title: string;
  status: AppStatus;
  statusLabel: string;
  fiscalYear: number;
  fiscalYearLocked: boolean;
  lockVersion: number;
  currentVersion: number;
  viewingVersion: number;
  applicant: { id: string; name: string };
  manager: { id: string; name: string } | null;
  managers: ManagerOption[];
  policy: Policy;
  route: string;
  steps: RouteStep[];
  form: FormSnapshot;
  data: Record<string, unknown>;
  fields: { key: string; label: string; value: string; help?: string }[];
  diff: { field: string; label: string; before: string; after: string }[];
  versions: { number: number; reason: string; comment: string; createdAt: string }[];
  actions: { action: WorkflowAction; comment: "required" | "optional" }[];
  canEdit: boolean;
  history: {
    id: string;
    action: string;
    label: string;
    comment: string;
    actorName: string;
    createdAt: string;
  }[];
  createdAt: string;
  updatedAt: string;
  renewedFrom: string | null;
  sourceTicketId: string | null;
  eventId: string | null;
  training: { state: string; label: string; courseHref: string };
  notice: { spotCheck: boolean; conditions: NoticeCondition[] } | null;
};

type Filters = {
  status?: string;
  type?: string;
  applicantId?: string;
  fiscalYear?: number;
  q?: string;
  review?: boolean;
};

export async function planApplicationDraft(input: {
  actor: Actor;
  type: AppType;
  fiscalYear: number;
  data: unknown;
  renewedFrom?: string | null;
  applicant?: Pick<Actor, "id" | "managerId">;
  managerId?: string | null;
  sourceTicketId?: string | null;
  eventId?: string | null;
  withoutNotice?: boolean;
}): Promise<{ id: string; settings: StoredSettings; write: (tx: Queryable) => Promise<void> }> {
  if (!isAppType(input.type)) throw new AppError("申請種別が不正です", 400, "validation");
  if (input.eventId) {
    const linked = await sql<{ status: string; fiscal_year: number }>(
      "select status, fiscal_year from events where id = $1",
      [input.eventId],
    );
    const event = linked[0];
    if (!event || event.status !== "published") throw new AppError("登録済みのイベントだけ申請できます", 400, "validation");
    if (Number(event.fiscal_year) !== input.fiscalYear) throw new AppError("イベントの年度と申請の年度が違います", 400, "validation");
  }
  if (isEventType(input.type)) requireModule("events");
  const applicant = input.applicant ?? input.actor;
  const onBehalf = applicant.id !== input.actor.id;
  if (onBehalf) {
    if (!can(input.actor, "application.create.on_behalf")) {
      throw new AppError("他の利用者に代わって申請を作成する権限がありません", 403, "forbidden");
    }
  } else if (!canCreate(input.actor)) {
    throw new AppError("申請を作成する権限がありません", 403, "forbidden");
  } else {
    requireTypeCapability(input.actor, input.type);
  }
  if (!Number.isInteger(input.fiscalYear)) throw new AppError("年度が不正です", 400, "validation");
  const settings = await getSettings();
  assertYearOpen(input.fiscalYear, settings);
  const workflow = loadWorkflow(input.type);
  const form = loadForm(workflow.form);
  const data = await checkedFiles({ query: sql }, { actor: input.actor, applicationId: null, form, data: normalizeFormData(form, input.data) });
  const policy: Policy = { ...policyFor(input.type, settings), ...(input.withoutNotice ? { notice: "withheld" } : {}) };
  const managerId = await managerToStore({ query: sql }, applicant, input.managerId, "application.approve.manager");
  const id = randomUUID();
  return {
    id,
    settings,
    write: async (tx) => {
      await tx.query(
        `insert into applications (
          id, type, title, applicant_id, manager_id, fiscal_year, status, current_version, lock_version,
          policy, workflow_snapshot, form_snapshot, renewed_from, source_ticket_id, event_id
        ) values ($1,$2,$3,$4,$5,$6,'draft',1,1,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11,$12)`,
        [
          id,
          input.type,
          titleFrom(data),
          applicant.id,
          managerId,
          input.fiscalYear,
          JSON.stringify(policy),
          JSON.stringify(workflow),
          JSON.stringify(form),
          input.renewedFrom ?? null,
          input.sourceTicketId ?? null,
          input.eventId ?? null,
        ],
      );
      await tx.query(
        `insert into application_versions (id, application_id, version_number, data, created_by, reason)
         values ($1,$2,1,$3::jsonb,$4,'initial')`,
        [randomUUID(), id, JSON.stringify(data), applicant.id],
      );
      await appendAudit(tx, {
        entityType: "application",
        entityId: id,
        actorUserId: input.actor.id,
        action: "create",
        toStatus: "draft",
        payload: { type: input.type, fiscalYear: input.fiscalYear, renewedFrom: input.renewedFrom ?? null, sourceTicketId: input.sourceTicketId ?? null },
      });
    },
  };
}

export async function createApplication(input: {
  actor: Actor;
  type: AppType;
  fiscalYear: number;
  data: unknown;
  submit: boolean;
  renewedFrom?: string | null;
  applicant?: Pick<Actor, "id" | "managerId">;
  managerId?: string | null;
  sourceTicketId?: string | null;
  eventId?: string | null;
  withoutNotice?: boolean;
  tx?: Queryable;
}): Promise<{ id: string }> {
  const plan = await planApplicationDraft(input);
  if (input.submit) {
    const workflow = loadWorkflow(input.type);
    const form = loadForm(workflow.form);
    validateForSubmit(form, normalizeFormData(form, input.data));
  }
  if (input.tx) {
    if (input.submit) throw new AppError("同じ処理の中では下書きだけ作成できます", 500, "internal");
    await plan.write(input.tx);
    return { id: plan.id };
  }
  const outcome = await withTransaction(async (tx) => {
    await plan.write(tx);
    if (!input.submit) return null;
    return transitionInTx(tx, {
      actor: input.actor,
      applicationId: plan.id,
      action: "submit",
      comment: "",
      lockVersion: 1,
      settings: plan.settings,
    });
  });
  if (outcome?.notice) await safeNotify(outcome.notice);
  return { id: plan.id };
}

export async function previewRoute(input: {
  actor: Actor;
  applicationId?: string;
  type?: AppType;
  data: unknown;
}): Promise<RoutePreview> {
  const { actor } = input;
  const db: Queryable = { query: sql };
  const settings = await getSettings();
  const target = input.applicationId ? await ownDraft(actor, input.applicationId) : newRequest(actor, input.type, settings);
  const data = normalizeFormData(target.form, input.data);
  const { assertAddressLength, assertContributionAllowed, judgeNotice } = await import("./notice-route");
  const { assertPermitPossible } = await import("./permits");
  assertAddressLength(data);
  const judgment = await judgeNotice(db, { ...target, applicationId: input.applicationId ?? "", actor, applicantId: actor.id, managerId: actor.managerId ?? "", data, settings });
  const stop = await (async () => {
    if (usesProject(target.type)) await assertContributionAllowed(db, data);
    if (target.type === "project_registration") requireTypeCapability(actor, target.type);
    const typed = target.type === "community_membership" ? ["communityUrl", "startsOn", "endsOn"] : ["repositoryUrl"];
    if (typed.every((key) => urlsOf(data, key).length > 0)) await assertPermitPossible(db, { applicantId: actor.id, type: target.type, data });
    await assertTrainingAllowsSubmit(db, { userId: actor.id, applicationId: input.applicationId ?? "", type: target.type, renewedFrom: target.renewedFrom, settings });
    return null;
  })().catch((error: unknown) => {
    if (error instanceof AppError) return error;
    throw error;
  });
  return {
    type: target.type,
    policy: { ...agreementPolicy(target.type, target.policy, data), ...(judgment.allowed ? { notice: "filed" } : {}) },
    judgment,
    blocked: stop ? { message: stop.message, href: String(stop.details?.courseHref ?? stop.details?.href ?? "") } : null,
  };
}

// A blanket approval can outlast its fiscal year, and the OSPO must still be able to withdraw it.
function givesGrant(row: AppRow): boolean {
  return row.status === "completed" && Boolean(parseJson<Policy>(row.policy).grant);
}

function usesProject(type: AppType): boolean {
  return type === "contribution" || type === "project_registration" || type === "blanket_contribution";
}

function requireTypeCapability(actor: Actor, type: AppType): void {
  if (isEventType(type)) requireCapability(actor, "events.apply", "イベントの申請を作成する権限がありません");
  if (type === "project_registration") requireCapability(actor, "project.create", "プロジェクトの登録を申請する権限がありません");
}

function newRequest(actor: Actor, type: AppType | undefined, settings: StoredSettings) {
  if (!isAppType(type)) throw new AppError("申請種別が不正です", 400, "validation");
  if (!canCreate(actor)) throw new AppError("申請を作成する権限がありません", 403, "forbidden");
  if (isEventType(type)) requireModule("events");
  const workflow = loadWorkflow(type);
  return { type, workflow, form: loadForm(workflow.form), policy: policyFor(type, settings), status: "draft", renewedFrom: null };
}

async function ownDraft(actor: Actor, id: string) {
  if (!UUID_RE.test(id)) throw new AppError("申請が見つかりません", 404, "not_found");
  const row = (await sql<AppRow>(`${detailSelect()} where a.id = $1`, [id]))[0];
  if (!row || row.applicant_id !== actor.id || (row.status !== "draft" && row.status !== "returned")) throw new AppError("申請が見つかりません", 404, "not_found");
  return {
    type: row.type,
    workflow: parseWorkflow(parseJson(row.workflow_snapshot)),
    form: parseJson<FormSnapshot>(row.form_snapshot),
    policy: parseJson<Policy>(row.policy),
    status: row.status,
    renewedFrom: row.renewed_from,
  };
}

export async function saveApplication(input: {
  actor: Actor;
  applicationId: string;
  fiscalYear: number;
  data: unknown;
  lockVersion: number;
  managerId?: string | null;
}): Promise<{ lockVersion: number }> {
  if (!Number.isInteger(input.fiscalYear)) throw new AppError("年度が不正です", 400, "validation");
  const settings = await getSettings();
  const saved = await withTransaction(async (tx) => {
    const row = await lockRow(tx, input.applicationId);
    if (row.applicant_id !== input.actor.id) throw new AppError("この申請を編集する権限がありません", 403, "forbidden");
    if (row.status !== "draft" && row.status !== "returned") {
      throw new AppError("この状態では編集できません", 409, "invalid_transition");
    }
    if (Number(row.lock_version) !== input.lockVersion) conflict();
    assertYearOpen(Number(row.fiscal_year), settings);
    assertYearOpen(input.fiscalYear, settings);
    const form = parseJson<FormSnapshot>(row.form_snapshot);
    const data = await checkedFiles(tx, { actor: input.actor, applicationId: row.id, form, data: normalizeFormData(form, input.data) });
    const managerId = await managerToStore(
      tx,
      { id: row.applicant_id, managerId: row.manager_id },
      input.managerId,
      "application.approve.manager",
    );
    const updated = await tx.query<{ lock_version: number }>(
      `update applications
       set title = $1, fiscal_year = $2, manager_id = $5, lock_version = lock_version + 1, updated_at = now()
       where id = $3 and lock_version = $4
       returning lock_version`,
      [titleFrom(data), input.fiscalYear, row.id, row.lock_version, managerId],
    );
    if (!updated[0]) conflict();
    await tx.query(
      `update application_versions set data = $1::jsonb where application_id = $2 and version_number = $3`,
      [JSON.stringify(data), row.id, row.current_version],
    );
    await appendAudit(tx, {
      entityType: "application",
      entityId: row.id,
      actorUserId: input.actor.id,
      action: "save",
      fromStatus: row.status,
      toStatus: row.status,
      payload: { fiscalYear: input.fiscalYear, version: Number(row.current_version) },
    });
    return Number(updated[0].lock_version);
  });
  return { lockVersion: saved };
}

export async function transitionApplication(input: {
  actor: Actor;
  applicationId: string;
  action: WorkflowAction;
  comment?: string;
  lockVersion: number;
}): Promise<{ status: AppStatus; warning: string | null }> {
  const settings = await getSettings();
  const outcome = await withTransaction(async (tx) =>
    transitionInTx(tx, { ...input, settings }),
  );
  if (outcome.notice) await safeNotify(outcome.notice);
  return { status: outcome.status, warning: outcome.warning };
}

export async function listApplications(actor: Actor, filters: Filters = {}): Promise<ApplicationListItem[]> {
  const params: unknown[] = [];
  const where = [filters.review ? reviewClause(actor, params) : scopeClause(actor, params)];
  if (filters.status === "notice") where.push(FILED);
  else if (filters.status && filters.status in STATUS_LABEL) {
    params.push(filters.status);
    where.push(`a.status = $${params.length}`);
  }
  if (isAppType(filters.type)) {
    params.push(filters.type);
    where.push(`a.type = $${params.length}`);
  }
  if (filters.applicantId && UUID_RE.test(filters.applicantId)) {
    params.push(filters.applicantId);
    where.push(`a.applicant_id = $${params.length}`);
  }
  if (filters.fiscalYear && Number.isInteger(filters.fiscalYear)) {
    params.push(filters.fiscalYear);
    where.push(`a.fiscal_year = $${params.length}`);
  }
  const keyword = filters.q?.trim();
  if (keyword) {
    params.push(`%${keyword.replace(/[\\%_]/g, (char) => `\\${char}`)}%`);
    const mark = `$${params.length}`;
    where.push(
      `(a.title ilike ${mark} escape '\\' or au.name ilike ${mark} escape '\\' or v.data::text ilike ${mark} escape '\\')`,
    );
  }
  return queryList(where.join(" and "), params, filters.review ? await reviewable(actor) : undefined);
}

export async function listInbox(actor: Actor): Promise<ApplicationListItem[]> {
  const params: unknown[] = [];
  const parts: string[] = [];
  if (can(actor, "application.read.own")) {
    params.push(actor.id);
    parts.push(`a.applicant_id = $${params.length} and a.status in ('draft', 'returned')`);
  }
  parts.push(reviewClause(actor, params));
  const review = await reviewable(actor);
  return queryList(parts.map((part) => `(${part})`).join(" or "), params, (row) => row.status === "draft" || row.status === "returned" || review(row));
}

async function reviewable(actor: Actor): Promise<(row: AppRow) => boolean> {
  const { demoMode } = await getSettings();
  return (row) => canDecide(actor, row) && selfApproval(actor, { applicantId: row.applicant_id, managerId: row.manager_id }, "approve", demoMode) !== "block";
}

function reviewClause(actor: Actor, params: unknown[]): string {
  const parts: string[] = [];
  if (can(actor, "application.approve.manager.any")) {
    parts.push(`a.status = 'manager_review'`);
  } else if (can(actor, "application.approve.manager")) {
    params.push(actor.id);
    parts.push(`a.manager_id = $${params.length} and a.status = 'manager_review'`);
  }
  if (can(actor, "application.approve.ospo")) parts.push(`a.status = 'ospo_review'`);
  if (can(actor, "application.approve.legal")) parts.push(`a.status = 'legal_review'`);
  return parts.length === 0 ? "false" : `(${parts.join(" or ")})`;
}

export async function listInProgress(actor: Actor): Promise<ApplicationListItem[]> {
  return queryList(
    `a.applicant_id = $1 and a.status in ('manager_review', 'ospo_review', 'legal_review', 'approved')`,
    [actor.id],
  );
}

export async function getApplication(actor: Actor, id: string, version?: number): Promise<ApplicationDetail> {
  if (!UUID_RE.test(id)) throw new AppError("申請が見つかりません", 404, "not_found");
  const rows = await sql<AppRow>(
    `${detailSelect()} where a.id = $1`,
    [id],
  );
  const row = rows[0];
  if (!row) throw new AppError("申請が見つかりません", 404, "not_found");
  if (!canView(actor, row)) throw new AppError("この申請を見る権限がありません", 403, "forbidden");
  const settings = await getSettings();
  const form = parseJson<FormSnapshot>(row.form_snapshot);
  const workflow = parseWorkflow(parseJson(row.workflow_snapshot));
  const versions = await sql<{ version_number: number; data: unknown; reason: string; comment: string; created_at: unknown }>(
    `select version_number, data, reason, comment, created_at
     from application_versions where application_id = $1 order by version_number`,
    [id],
  );
  const viewing = version && versions.some((item) => Number(item.version_number) === version) ? version : Number(row.current_version);
  const current = versions.find((item) => Number(item.version_number) === viewing);
  if (!current) throw new AppError("申請が見つかりません", 404, "not_found");
  const data = parseJson<Record<string, unknown>>(current.data);
  const saved = parseJson<Policy>(row.policy);
  const policy = row.status === "draft" || row.status === "returned" ? agreementPolicy(row.type, saved, data) : saved;
  const previous = versions.find((item) => Number(item.version_number) === viewing - 1);
  const diff = previous ? diffData(form, parseJson<Record<string, unknown>>(previous.data), data) : [];
  const locked = isFiscalYearLocked(Number(row.fiscal_year), settings);
  const onCurrent = viewing === Number(row.current_version);
  const canEdit = onCurrent && !locked && row.applicant_id === actor.id && (row.status === "draft" || row.status === "returned");
  const provisional = onCurrent && row.type === "contribution" && IN_REVIEW.includes(row.status) && (await (await import("./permits")).isProvisional({ query: sql }, data));
  const actions = !onCurrent || (locked && !givesGrant(row))
    ? []
    : availableTransitions(workflow, row.status, policy)
        .filter((item) => actorAllows(actor, { applicantId: row.applicant_id, managerId: row.manager_id }, item))
        .filter((item) => selfApproval(actor, { applicantId: row.applicant_id, managerId: row.manager_id }, item.action, settings.demoMode) !== "block")
        .filter((item) => !(provisional && completesReview(item)))
        .map((item) => ({ action: item.action, comment: item.comment }));
  const history = await sql<{ id: string; action: string; comment: string; payload: unknown; actor_name: string | null; created_at: unknown }>(
    `select e.id, e.action, e.comment, e.payload, u.name as actor_name, e.created_at
     from audit_events e
     left join users u on u.id = e.actor_user_id
     where e.entity_type = 'application' and e.entity_id = $1
     order by e.seq asc`,
    [id],
  );
  const complete = filed(row);
  const submitted = complete ? history.findLast((item) => item.action === "submit") : undefined;
  return {
    id: row.id,
    type: row.type,
    typeLabel: TYPE_LABEL[row.type],
    title: row.title,
    status: row.status,
    statusLabel: STATUS_LABEL[row.status],
    fiscalYear: Number(row.fiscal_year),
    fiscalYearLocked: locked,
    lockVersion: Number(row.lock_version),
    currentVersion: Number(row.current_version),
    viewingVersion: viewing,
    applicant: { id: row.applicant_id, name: row.applicant_name },
    manager: chosenManager(row.applicant_id, row.manager_id)
      ? { id: row.manager_id, name: row.manager_name }
      : null,
    managers: canEdit && policy.managerRequired ? await listManagers({ query: sql }, row.applicant_id, "application.approve.manager") : [],
    policy,
    provisional,
    project: row.type === "project_registration" || row.type === "blanket_contribution" ? await (await import("./permits")).projectFor(actor, urlsOf(data, "repositoryUrl")) : undefined,
    route: routeSummary(policy),
    steps: routeSteps(row.status, policy),
    form,
    data,
    fields: form.ui.order.map((key) => ({
      key,
      label: textOf(form.ui.fields[key]?.label, "ja", key),
      value: displayValue(form, key, data[key]),
      help: form.ui.fields[key]?.help ? textOf(form.ui.fields[key]?.help, "ja") : undefined,
    })),
    diff,
    versions: versions.map((item) => ({
      number: Number(item.version_number),
      reason: item.reason,
      comment: item.comment,
      createdAt: asIso(item.created_at),
    })),
    actions,
    canEdit,
    addedFiles: (await addedFiles([id])).get(id) ?? [],
    canAddFiles: takesFiles(actor, { applicantId: row.applicant_id, status: row.status, locked }) && laterFields(form).length > 0,
    history: history.map((item) => ({
      id: item.id,
      action: item.action,
      label: ACTION_LABEL[item.action] ?? item.action,
      comment: item.comment,
      actorName: item.actor_name || "—",
      createdAt: asIso(item.created_at),
    })),
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
    renewedFrom: row.renewed_from,
    sourceTicketId: row.source_ticket_id,
    eventId: row.event_id,
    notice: complete && submitted ? { ...complete, conditions: parseJson<{ notice: NoticeJudgment }>(submitted.payload).notice.conditions } : null,
    training: await describeTraining(
      { query: (text, params) => sql(text, params ?? []) },
      {
        userId: row.applicant_id,
        applicationId: row.id,
        type: row.type,
        renewedFrom: row.renewed_from,
        settings,
      },
    ),
  };
}

export async function renewApplication(input: { actor: Actor; applicationId: string }): Promise<{ id: string }> {
  const source = await getApplication(input.actor, input.applicationId);
  if (source.applicant.id !== input.actor.id) throw new AppError("再申請できるのは申請者本人です", 403, "forbidden");
  if (source.status !== "completed") throw new AppError("完了した申請だけ再申請できます", 409, "invalid_transition");
  const created = await createApplication({
    actor: input.actor,
    type: source.type,
    fiscalYear: source.policy.grant ? currentFiscalYear(new Date(), (await getSettings()).fiscalYearStartMonth) : source.fiscalYear,
    data: currentNames(source.data),
    submit: false,
    renewedFrom: source.id,
  });
  return created;
}

export async function copyApplication(input: { actor: Actor; applicationId: string }): Promise<{ id: string }> {
  const source = await getApplication(input.actor, input.applicationId);
  const settings = await getSettings();
  const event = source.eventId
    ? (await sql<{ id: string; fiscal_year: number }>("select id, fiscal_year from events where id = $1 and status = 'published'", [source.eventId]))[0]
    : undefined;
  const open = event && !isFiscalYearLocked(Number(event.fiscal_year), settings) ? event : undefined;
  return createApplication({
    actor: input.actor,
    type: source.type,
    fiscalYear: open ? Number(open.fiscal_year) : currentFiscalYear(new Date(), settings.fiscalYearStartMonth),
    data: copiedValues(source.data),
    submit: false,
    eventId: open?.id ?? null,
  });
}

const IN_REVIEW: AppStatus[] = ["manager_review", "ospo_review", "legal_review"];

function completesReview(transition: { action: string; to: string }): boolean {
  return transition.action === "approve" && !IN_REVIEW.includes(transition.to as AppStatus);
}

async function transitionInTx(
  tx: Queryable,
  input: {
    actor: Actor;
    applicationId: string;
    action: WorkflowAction;
    comment?: string;
    lockVersion: number;
    settings: StoredSettings;
  },
): Promise<{ notice: NotifyEvent | null; status: AppStatus; warning: string | null }> {
  const row = await lockRow(tx, input.applicationId);
  if (Number(row.lock_version) !== input.lockVersion) conflict();
  if (!(input.action === "send_back" && givesGrant(row))) assertYearOpen(Number(row.fiscal_year), input.settings);
  const workflow = parseWorkflow(parseJson(row.workflow_snapshot));
  const form = parseJson<FormSnapshot>(row.form_snapshot);
  const data = await versionData(tx, row.id, Number(row.current_version));
  const saved = parseJson<Policy>(row.policy);
  const stored = input.action === "submit" ? agreementPolicy(row.type, saved, data) : saved;
  const { assertContributionAllowed, judgeNotice, spotCheckTarget } = await import("./notice-route");
  const { approveRegistration, assertPermitPossible, grantBlanket, isProvisional } = await import("./permits");
  const judgment = input.action === "submit"
    ? await judgeNotice(tx, { actor: input.actor, applicantId: row.applicant_id, managerId: row.manager_id, status: row.status, applicationId: row.id, renewedFrom: row.renewed_from, workflow, form, policy: stored, data, settings: input.settings })
    : null;
  const policy: Policy = judgment?.allowed ? { ...stored, notice: "allowed" } : stored;
  const transition = findTransition(workflow, row.status, input.action, policy);
  const ref = { applicantId: row.applicant_id, managerId: row.manager_id };
  if (!actorAllows(input.actor, ref, transition)) throw new AppError("この操作をする権限がありません", 403, "forbidden");
  const duty = selfApproval(input.actor, ref, input.action, input.settings.demoMode);
  if (duty === "block") throw new AppError("自分の申請は承認できません", 403, "forbidden");
  const comment = (input.comment ?? "").trim();
  if (transition.comment === "required" && comment.length === 0) {
    throw new AppError("コメントを記入してください", 400, "comment_required");
  }
  if (comment.length > 1000) throw new AppError("コメントが長すぎます", 400, "validation");
  if (input.action === "submit") {
    if (row.type === "project_registration" && input.actor.id === row.applicant_id) requireTypeCapability(input.actor, row.type);
    validateForSubmit(form, data);
    if (policy.managerRequired && !judgment?.allowed) {
      await assertManagerAvailable(tx, row.applicant_id, row.manager_id, "application.approve.manager");
    }
    await assertTrainingAllowsSubmit(tx, {
      userId: row.applicant_id,
      applicationId: row.id,
      type: row.type,
      renewedFrom: row.renewed_from,
      settings: input.settings,
    });
    if (usesProject(row.type)) await assertContributionAllowed(tx, data);
    await assertPermitPossible(tx, { applicantId: row.applicant_id, type: row.type, data });
  }
  if (row.type === "contribution" && completesReview(transition) && (await isProvisional(tx, data))) {
    throw new AppError("プロジェクトの登録が承認されるまで、最後の承認はできません", 409, "provisional_project", { href: "/projects" });
  }
  let nextVersion = Number(row.current_version);
  if (transition.newVersion) {
    nextVersion += 1;
    await tx.query(
      `insert into application_versions (id, application_id, version_number, data, created_by, reason, comment)
       select $1, application_id, $2, data, $3, 'send_back', $4
       from application_versions
       where application_id = $5 and version_number = $6`,
      [randomUUID(), nextVersion, input.actor.id, comment, row.id, row.current_version],
    );
  }
  const nextPolicy: Policy = judgment?.allowed
    ? { ...stored, notice: "filed", spotCheck: spotCheckTarget(row.id, input.settings.prereview.spotCheckRate) }
    : transition.guard === "noticeFiled"
      ? { ...stored, notice: "withheld", spotCheck: undefined }
      : input.action === "to_legal"
        ? { ...stored, legalRequired: true }
        : stored;
  if (transition.to === "completed" && (row.type === "project_registration" || row.type === "blanket_contribution")) {
    await assertContributionAllowed(tx, data);
    const request = { actorId: input.actor.id, applicantId: row.applicant_id, applicationId: row.id, type: row.type, data, settings: input.settings };
    if (row.type === "project_registration") await approveRegistration(tx, request);
    if (row.type === "blanket_contribution") nextPolicy.grant = await grantBlanket(tx, request);
  }
  const updated = await tx.query<{ status: AppStatus }>(
    `update applications
     set status = $1, current_version = $2, lock_version = lock_version + 1, updated_at = now(), policy = $6::jsonb
     where id = $3 and lock_version = $4 and status = $5
     returning status`,
    [transition.to, nextVersion, row.id, row.lock_version, row.status, JSON.stringify(nextPolicy)],
  );
  if (!updated[0]) conflict();
  await appendAudit(tx, {
    entityType: "application",
    entityId: row.id,
    actorUserId: input.actor.id,
    action: input.action,
    fromStatus: row.status,
    toStatus: transition.to,
    comment,
    payload: { version: nextVersion, selfApproval: duty, ...(input.action === "send_back" && row.type === "contribution" ? { addresses: [...urlsOf(data, "repositoryUrl"), ...urlsOf(data, "pullRequestUrl")] } : {}), ...(judgment?.offered ? { notice: { ...judgment, spotCheck: nextPolicy.spotCheck ?? false } } : {}) },
  });
  return {
    status: transition.to as AppStatus,
    notice: noticeFor(row, transition.to, nextPolicy),
    warning: duty === "warn" ? SELF_APPROVAL_WARNING : null,
  };
}

function noticeFor(row: AppRow, to: string, policy: Policy): NotifyEvent | null {
  const href = `/applications/${row.id}`;
  const body = row.title;
  if (policy.notice === "filed") {
    return { capability: "note.manage", title: policy.spotCheck ? "届け出が成立しました（抜き取り確認の対象）" : "届け出が成立しました", body, href };
  }
  if (to === "manager_review") return { userId: row.manager_id, title: "承認のお願い", body, href };
  if (to === "ospo_review") return { capability: "application.approve.ospo", title: "OSPO審査のお願い", body, href };
  if (to === "legal_review") return { capability: "application.approve.legal", title: "法務審査のお願い", body, href };
  if (to === "approved") return { userId: row.applicant_id, title: "申請が承認されました", body, href };
  if (to === "returned") return { userId: row.applicant_id, title: "申請が差し戻されました", body, href };
  if (to === "completed") return { userId: row.applicant_id, title: "申請が完了しました", body, href };
  if (to === "rejected") return { userId: row.applicant_id, title: "申請は却下されました", body, href };
  return null;
}

async function lockRow(tx: Queryable, id: string): Promise<AppRow> {
  if (!UUID_RE.test(id)) throw new AppError("申請が見つかりません", 404, "not_found");
  const rows = await tx.query<AppRow>(
    `update applications as a set lock_version = a.lock_version
     where a.id = $1
     returning *`,
    [id],
  );
  const row = rows[0];
  if (!row) throw new AppError("申請が見つかりません", 404, "not_found");
  const names = await tx.query<{ applicant_name: string; manager_name: string }>(
    `select au.name as applicant_name, mu.name as manager_name
     from users au, users mu
     where au.id = $1 and mu.id = $2`,
    [row.applicant_id, row.manager_id],
  );
  return { ...row, applicant_name: names[0]?.applicant_name ?? "", manager_name: names[0]?.manager_name ?? "" };
}

async function versionData(tx: Queryable, id: string, version: number): Promise<Record<string, unknown>> {
  const rows = await tx.query<{ data: unknown }>(
    `select data from application_versions where application_id = $1 and version_number = $2`,
    [id, version],
  );
  if (!rows[0]) throw new AppError("申請が見つかりません", 404, "not_found");
  return parseJson<Record<string, unknown>>(rows[0].data);
}

function assertYearOpen(fiscalYear: number, settings: StoredSettings): void {
  if (isFiscalYearLocked(fiscalYear, settings)) {
    throw new AppError(`${fiscalYear}年度は参照のみです`, 403, "fiscal_year_locked");
  }
}

function conflict(): never {
  throw new AppError("この申請はすでに更新されています。最新の内容を確認してください", 409, "conflict");
}

/** The requests that canView can allow. A caller filters the rows with canView. */
export function viewClause(actor: Actor, params: unknown[]): string {
  return `(${scopeClause(actor, params)} or ${reviewClause(actor, params)})`;
}

export function canView(actor: Actor, row: Pick<AppRow, "applicant_id" | "manager_id" | "status" | "policy" | "workflow_snapshot">): boolean {
  if (can(actor, "application.read.all")) return true;
  if (can(actor, "application.read.own") && actor.id === row.applicant_id) return true;
  if (can(actor, "application.read.team") && actor.id === row.manager_id) return true;
  if (can(actor, "note.manage") && parseJson<Policy>(row.policy).notice) return true;
  return canDecide(actor, row);
}

function canDecide(actor: Actor, row: Pick<AppRow, "applicant_id" | "manager_id" | "status" | "policy" | "workflow_snapshot">): boolean {
  if (!(REVIEW_STATUSES as readonly string[]).includes(row.status)) return false;
  const workflow = parseWorkflow(parseJson(row.workflow_snapshot));
  return availableTransitions(workflow, row.status, parseJson<Policy>(row.policy)).some((item) =>
    actorAllows(actor, { applicantId: row.applicant_id, managerId: row.manager_id }, item),
  );
}

export const FILED = "json_extract(a.policy, '$.notice') = 'filed'";

function scopeClause(actor: Actor, params: unknown[]): string {
  if (can(actor, "application.read.all")) return "true";
  params.push(actor.id);
  const mark = `$${params.length}`;
  const parts: string[] = [];
  if (can(actor, "application.read.own")) parts.push(`a.applicant_id = ${mark}`);
  if (can(actor, "application.read.team")) parts.push(`a.manager_id = ${mark}`);
  if (can(actor, "note.manage")) parts.push(FILED);
  if (parts.length === 0) return "false";
  return `(${parts.join(" or ")})`;
}

function detailSelect(): string {
  return `select a.*, au.name as applicant_name, mu.name as manager_name
    from applications a
    join users au on au.id = a.applicant_id
    join users mu on mu.id = a.manager_id`;
}

function filed(row: AppRow): { spotCheck: boolean } | null {
  const policy = parseJson<Policy>(row.policy);
  return policy.notice === "filed" ? { spotCheck: policy.spotCheck === true } : null;
}

async function queryList(where: string, params: unknown[], keep: (row: AppRow) => boolean = () => true): Promise<ApplicationListItem[]> {
  const rows = await sql<AppRow>(
    `${detailSelect()}
     left join application_versions v on v.application_id = a.id and v.version_number = a.current_version
     where ${where}
     order by a.updated_at desc
     limit 200`,
    params,
  );
  return rows.filter(keep).map((row) => ({
    id: row.id,
    title: row.title,
    type: row.type,
    typeLabel: TYPE_LABEL[row.type] ?? row.type,
    status: row.status,
    statusLabel: STATUS_LABEL[row.status] ?? row.status,
    fiscalYear: Number(row.fiscal_year),
    applicantId: row.applicant_id,
    applicantName: row.applicant_name,
    updatedAt: asIso(row.updated_at),
    notice: filed(row),
  }));
}

function parseJson<T>(value: unknown): T {
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      throw new AppError("保存データを読めません", 422, "corrupt");
    }
  }
  if (value == null) throw new AppError("保存データを読めません", 422, "corrupt");
  return value as T;
}

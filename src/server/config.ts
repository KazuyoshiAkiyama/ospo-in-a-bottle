// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { readdirSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { readMergedSettings, readReplaceableText } from "./config-files";
import { AppError } from "./errors";
import { BUILTIN_ROLES, isCapability, type Capability, type RoleDefaults } from "../shared/capabilities";
import { safeHttpUrl } from "../shared/safe-url";
import { WORKFLOW_ACTIONS } from "../shared/workflow-actions";
import type { AppType, EducationSettings, EventSettings, FormSnapshot, Guard, PrereviewSettings, Relation, Requirement, WorkflowAction } from "./types";

export type SettingsFile = {
  retentionYears: number;
  fiscalYearStartMonth: number;
  requireManagerApproval: boolean;
  requireLegalForPublication: boolean;
  contributionSimpleRoute: boolean;
  demoMode: boolean;
  education: EducationSettings;
  prereview: PrereviewSettings;
  events: EventSettings;
};

export type AuthFile = {
  provider: "dev" | "oidc";
  oidc: {
    issuer: string;
    clientId: string;
    clientSecretEnv: string;
    scopes: string;
    allowedDomains: string[];
  };
};

export type TransitionDef = {
  from: string;
  action: WorkflowAction;
  to: string;
  anyOf: Requirement[];
  guard: Guard;
  comment: "required" | "optional";
  newVersion: boolean;
};

export type WorkflowFile = {
  id: string;
  version: number;
  applicationType: AppType | "qualification";
  label: string | { ja?: string; en?: string };
  form: string;
  transitions: TransitionDef[];
};

export function loadSettingsFile(): SettingsFile {
  const raw = readMergedSettings("settings.yaml") as Partial<SettingsFile>;
  const settings = {
    retentionYears: Number(raw.retentionYears ?? 5),
    fiscalYearStartMonth: Number(raw.fiscalYearStartMonth ?? 4),
    requireManagerApproval: raw.requireManagerApproval !== false,
    requireLegalForPublication: raw.requireLegalForPublication !== false,
    contributionSimpleRoute: raw.contributionSimpleRoute !== false,
    demoMode: resolveDemoMode(raw.demoMode === true),
    education: educationFrom(raw.education),
    prereview: prereviewFrom(raw.prereview),
    events: eventsFrom(raw.events),
  };
  validateSettings(settings);
  return settings;
}

export function educationFrom(raw: Partial<EducationSettings> | undefined): EducationSettings {
  return {
    requiredContributionFirst: raw?.requiredContributionFirst !== false,
    requiredPublication: raw?.requiredPublication !== false,
    requiredRenewal: raw?.requiredRenewal === true,
    requiredQualification: raw?.requiredQualification !== false,
    courseId: String(raw?.courseId ?? "ospo-basic").trim() || "ospo-basic",
    validityMonths: Number(raw?.validityMonths ?? 12),
    guideUrl: String(raw?.guideUrl ?? "").trim(),
  };
}

export function prereviewFrom(raw: Partial<PrereviewSettings> | undefined): PrereviewSettings {
  const rate = raw?.spotCheckRate === undefined ? 0.1 : Number(raw.spotCheckRate);
  return {
    projectValidityMonths: Number(raw?.projectValidityMonths ?? 12),
    qualificationValidityMonths: Number(raw?.qualificationValidityMonths ?? 12),
    qualificationManagerConsent: raw?.qualificationManagerConsent !== false,
    fastRouteEnabled: raw?.fastRouteEnabled !== false,
    spotCheckRate: rate,
  };
}

export function eventsFrom(raw: Partial<EventSettings> | undefined): EventSettings {
  return {
    managerApproval: raw?.managerApproval !== false,
    legalDefault: raw?.legalDefault === true,
    requireLegalForSponsorship: raw?.requireLegalForSponsorship === true,
  };
}

export function resolveDemoMode(fallback: boolean): boolean {
  const raw = (process.env.OSPO_DEMO_MODE ?? "").trim().toLowerCase();
  if (raw === "false" || raw === "0" || raw === "off") return false;
  if (raw === "true" || raw === "1" || raw === "on") return true;
  return fallback;
}

export function validateSettings(input: SettingsFile): void {
  if (!Number.isInteger(input.retentionYears) || input.retentionYears < 1 || input.retentionYears > 30) {
    throw new AppError("保持年数は1から30です", 400, "settings");
  }
  if (!Number.isInteger(input.fiscalYearStartMonth) || input.fiscalYearStartMonth < 1 || input.fiscalYearStartMonth > 12) {
    throw new AppError("年度の開始月は1から12です", 400, "settings");
  }
  if (!Number.isInteger(input.education.validityMonths) || input.education.validityMonths < 1 || input.education.validityMonths > 120) {
    throw new AppError("研修の有効月数は1から120です", 400, "settings");
  }
  if (!input.education.courseId) throw new AppError("研修のコースIDが空です", 400, "settings");
  if (input.education.guideUrl && !safeHttpUrl(input.education.guideUrl)) {
    throw new AppError("案内URLは http または https だけです", 400, "settings");
  }
  if (!Number.isInteger(input.prereview.projectValidityMonths) || input.prereview.projectValidityMonths < 1 || input.prereview.projectValidityMonths > 120) {
    throw new AppError("プロジェクト審査の有効月数は1から120です", 400, "settings");
  }
  if (!Number.isInteger(input.prereview.qualificationValidityMonths) || input.prereview.qualificationValidityMonths < 1 || input.prereview.qualificationValidityMonths > 120) {
    throw new AppError("資格の有効月数は1から120です", 400, "settings");
  }
  if (input.prereview.spotCheckRate < 0 || input.prereview.spotCheckRate > 1) {
    throw new AppError("抜き取りの割合は0から1です", 400, "settings");
  }
}

export function loadAuthFile(): AuthFile {
  const raw = readMergedSettings("auth.yaml") as Partial<AuthFile> & { oidc?: Partial<AuthFile["oidc"]> };
  const provider = raw.provider ?? "dev";
  if (provider !== "oidc" && provider !== "dev") throw new AppError(`provider must be oidc or dev: ${String(provider)}`, 500, "config");
  const allowedDomains = (raw.oidc?.allowedDomains ?? []).map((domain) => String(domain).trim().toLowerCase());
  const wrong = allowedDomains.find((domain) => !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain));
  if (wrong !== undefined) throw new AppError(`allowedDomains must hold names like example.com: ${wrong}`, 500, "config");
  return {
    provider,
    oidc: {
      issuer: String(raw.oidc?.issuer ?? "").trim(),
      clientId: String(raw.oidc?.clientId ?? "").trim(),
      clientSecretEnv: String(raw.oidc?.clientSecretEnv ?? "OIDC_CLIENT_SECRET").trim(),
      scopes: String(raw.oidc?.scopes ?? "openid profile email").trim(),
      allowedDomains,
    },
  };
}

export type TicketConversionFile = {
  contractVersion: string;
  targets: Record<string, { enabled: boolean; map?: Record<string, string> }>;
};

export function loadTicketConversion(): TicketConversionFile {
  const raw = readMergedSettings("ticket-conversion.yaml") as Partial<TicketConversionFile>;
  const targets = raw.targets ?? {};
  return { contractVersion: String(raw.contractVersion ?? ""), targets };
}

export type CatalogItem = { id: string; label: { ja: string; en: string }; profileUrl?: string; example?: { ja: string; en: string } };

function catalogItems(raw: unknown, withProfile: boolean): CatalogItem[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new AppError("設定の一覧が空です", 500, "config");
  return raw.map((item) => {
    const row = item as { id?: string; label?: { ja?: string; en?: string }; profileUrl?: string; example?: { ja?: string; en?: string } };
    const id = String(row.id ?? "").trim();
    const ja = String(row.label?.ja ?? "").trim();
    const en = String(row.label?.en ?? "").trim();
    if (!id || !ja || !en) throw new AppError("設定の一覧に id と日本語・英語の表示名が必要です", 500, "config");
    return {
      id,
      label: { ja, en },
      profileUrl: withProfile ? String(row.profileUrl ?? "").trim() : undefined,
      example: row.example ? { ja: String(row.example.ja ?? "").trim(), en: String(row.example.en ?? "").trim() } : undefined,
    };
  });
}

export function loadQualificationCatalog(): { platforms: CatalogItem[]; scopes: CatalogItem[] } {
  const raw = readMergedSettings("qualification.yaml") as { platforms?: unknown; scopes?: unknown };
  return { platforms: catalogItems(raw.platforms, true), scopes: catalogItems(raw.scopes, false) };
}

export function loadInquiryCategories(): CatalogItem[] {
  const raw = readMergedSettings("inquiry-categories.yaml") as { categories?: unknown };
  return catalogItems(raw.categories, false);
}

export function loadPluginsFile(): { notifier: string; archive: string } {
  const { adapters, ...raw } = readMergedSettings("plugins.yaml") as { adapters: { notifier: string; archive: string } };
  if ("features" in raw) throw new AppError("replace features with modules. See CHANGELOG.md", 500, "config");
  if ("notifier" in raw || "archive" in raw) throw new AppError("write notifier and archive under adapters", 500, "config");
  return adapters;
}

function capabilityList(raw: unknown, owner: string): Capability[] {
  if (!Array.isArray(raw)) throw new AppError(`${owner} の権限の一覧がありません`, 500, "roles");
  const seen = new Set<Capability>();
  for (const id of raw as unknown[]) {
    if (!isCapability(id)) throw new AppError(`${owner} に未知の権限があります: ${String(id)}`, 500, "roles");
    if (seen.has(id)) throw new AppError(`${owner} に同じ権限が2回あります: ${id}`, 500, "roles");
    seen.add(id);
  }
  return [...seen];
}

export function parseRoles(raw: unknown): RoleDefaults {
  const value = (raw ?? {}) as { baseline?: unknown; roles?: { id?: string; capabilities?: unknown }[] };
  const items = catalogItems(value.roles, false);
  const ids = new Set(items.map((item) => item.id));
  if (ids.size !== items.length) throw new AppError("ロールの定義が重複しています", 500, "roles");
  const missing = BUILTIN_ROLES.filter((id) => !ids.has(id));
  if (missing.length > 0) throw new AppError(`標準のロールの定義がありません: ${missing.join(", ")}`, 500, "roles");
  return {
    baseline: capabilityList(value.baseline, "baseline"),
    roles: items.map((item, index) => ({
      id: item.id,
      label: item.label,
      capabilities: capabilityList(value.roles?.[index]?.capabilities, item.id),
    })),
  };
}

export function loadRolesFile(): RoleDefaults {
  return parseRoles(readMergedSettings("roles.yaml"));
}

export type ExportColumn = { key: string; header: string };

export type ExportTemplate = { sheet: string; excel: string; word: string; columns: ExportColumn[] };

export function loadExportTemplate(): ExportTemplate {
  const raw = readMergedSettings("templates/export.yaml") as Partial<ExportTemplate>;
  const columns = (raw.columns ?? []).map((column) => ({
    key: String(column.key ?? "").trim(),
    header: String(column.header ?? "").trim(),
  }));
  if (columns.length === 0 || columns.some((column) => !column.key || !column.header)) {
    throw new AppError("書き出しテンプレートの列が不正です", 500, "template");
  }
  const keys = new Set(columns.map((column) => column.key));
  if (keys.size !== columns.length) throw new AppError("書き出しテンプレートの列が重複しています", 500, "template");
  return {
    sheet: String(raw.sheet ?? "申請").trim() || "申請",
    excel: path.basename(String(raw.excel ?? "applications.xlsx")),
    word: path.basename(String(raw.word ?? "application.docx")),
    columns,
  };
}

const ACTIONS = new Set<string>(WORKFLOW_ACTIONS);
export const WORKFLOW_TYPES = new Set(["contribution", "publication", "qualification", "event_attendance", "event_talk", "sponsorship"]);
const GUARDS = new Set([
  "always",
  "managerRequired",
  "managerSkipped",
  "legalRequired",
  "legalSkipped",
  "qualificationManagerRequired",
  "qualificationManagerSkipped",
]);
const RELATIONS = new Set<unknown>(["applicant", "assigned_manager"]);
const LEGACY_ROLES = new Set(["applicant", "manager", "ospo", "legal", "admin"]);

/** Workflows and saved applications from before the capabilities name roles. */
function legacyRequirement(role: string, transition: { from: string; action: string; roles: string[] }, qualification: boolean): Requirement {
  if (role === "applicant") {
    if (qualification) return { capability: "qualification.apply", relation: "applicant" };
    return { capability: transition.action === "report" ? "application.report" : "application.submit", relation: "applicant" };
  }
  if (role === "manager") {
    return { capability: qualification ? "qualification.review.manager" : "application.approve.manager", relation: "assigned_manager" };
  }
  if (role === "ospo") return { capability: qualification ? "qualification.review.ospo" : "application.approve.ospo" };
  if (role === "legal") return { capability: "application.approve.legal" };
  if (transition.from === "manager_review") return { capability: "application.approve.manager.any" };
  if (transition.from === "manager_consent") return { capability: "qualification.review.manager.any" };
  // A stage whose own role is not listed was closed to that role, so its capability must not open it.
  if (transition.from === "ospo_review" && transition.roles.includes("ospo")) return legacyRequirement("ospo", transition, qualification);
  if (transition.from === "legal_review" && transition.roles.includes("legal")) return legacyRequirement("legal", transition, qualification);
  return { capability: "application.transition.on_behalf" };
}

type RawTransition = Partial<Omit<TransitionDef, "anyOf">> & { anyOf?: unknown; capabilities?: unknown; roles?: unknown };

function requirements(item: RawTransition, qualification: boolean): Requirement[] {
  const given = [item.anyOf, item.capabilities, item.roles].filter((value) => value !== undefined);
  const list = given[0];
  if (given.length !== 1 || !Array.isArray(list) || list.length === 0) {
    throw new AppError("ワークフローの権限は anyOf・capabilities・roles のどれか1つで指定してください", 500, "workflow");
  }
  if (item.roles !== undefined) {
    if (list.some((role) => !LEGACY_ROLES.has(role))) throw new AppError("ワークフローのロール定義が不正です", 500, "workflow");
    const transition = { from: String(item.from), action: String(item.action), roles: list };
    return list.map((role: string) => legacyRequirement(role, transition, qualification));
  }
  const entries = item.capabilities === undefined ? list : list.map((capability) => ({ capability }));
  return entries.map((entry: { capability?: unknown; relation?: unknown } | null) => {
    if (!isCapability(entry?.capability) || (entry.relation !== undefined && !RELATIONS.has(entry.relation))) {
      throw new AppError("ワークフローの権限の定義が不正です", 500, "workflow");
    }
    return entry.relation === undefined
      ? { capability: entry.capability }
      : { capability: entry.capability, relation: entry.relation as Relation };
  });
}

export function loadWorkflow(type: AppType): WorkflowFile {
  const workflows = loadAllWorkflows();
  const found = workflows.find((workflow) => workflow.applicationType === type);
  if (!found) throw new AppError("申請種別の定義がありません", 500, "workflow_missing");
  return found;
}

export function loadAllWorkflows(): WorkflowFile[] {
  const dir = path.join(process.cwd(), "config", "workflows");
  const files = readdirSync(dir).filter((file) => file.endsWith(".yaml") || file.endsWith(".yml")).sort();
  return files.map((file) => named(path.join("workflows", file), (text) => parseWorkflow(parse(text))));
}

/** Reads a workflow file, or the copy that an application keeps from the day it was created. */
export function parseWorkflow(raw: unknown): WorkflowFile {
  const value = (raw ?? {}) as Partial<Omit<WorkflowFile, "transitions">> & { transitions?: RawTransition[] };
  const applicationType = String(value.applicationType);
  if (!WORKFLOW_TYPES.has(applicationType)) {
    throw new AppError("ワークフローの申請種別が不正です", 500, "workflow");
  }
  const transitions = (value.transitions ?? []).map((item) => {
    if (!ACTIONS.has(String(item.action)) || !GUARDS.has(String(item.guard))) {
      throw new AppError("ワークフローの遷移定義が不正です", 500, "workflow");
    }
    return {
      from: String(item.from),
      action: item.action as WorkflowAction,
      to: String(item.to),
      anyOf: requirements(item, applicationType === "qualification"),
      guard: item.guard as Guard,
      comment: item.comment === "required" ? "required" : "optional",
      newVersion: Boolean(item.newVersion),
    } satisfies TransitionDef;
  });
  return {
    id: String(value.id),
    version: Number(value.version ?? 1),
    applicationType: applicationType as AppType | "qualification",
    label: (value.label ?? value.applicationType) as WorkflowFile["label"],
    form: String(value.form),
    transitions,
  };
}

export function loadForm(fileName: string): FormSnapshot {
  const safeName = path.basename(fileName);
  return named(path.join("forms", safeName), (text) => {
    const raw = JSON.parse(text) as FormSnapshot;
    if (!raw.schema || !raw.ui?.order || !raw.ui.fields) throw new AppError("フォーム定義が不正です", 500, "form");
    return raw;
  });
}

function named<T>(file: string, read: (text: string) => T): T {
  try {
    return read(readReplaceableText(file));
  } catch (error) {
    throw new AppError(`${file}: ${error instanceof Error ? error.message : String(error)}`, 500, "config");
  }
}

export type ImportProfile = {
  id: string;
  version: number;
  label: string;
  columns: Record<string, { header: string[]; required: boolean }>;
  categoryMap: Record<string, "sponsor" | "exhibit">;
};

const AMOUNT_FIELDS = ["fiscal_year", "category", "title", "counterparty", "amount_jpy", "occurred_on", "reference_no", "note"];

export function loadImportProfile(): ImportProfile {
  const raw = parse(readReplaceableText("import-profiles/default.yaml")) as {
    id?: string;
    version?: number;
    label?: string;
    columns?: Record<string, { header?: string[]; required?: boolean }>;
    categoryMap?: Record<string, string>;
  };
  const columns: ImportProfile["columns"] = {};
  for (const field of AMOUNT_FIELDS) {
    const column = raw.columns?.[field];
    const header = (column?.header ?? []).map((item) => String(item).trim()).filter(Boolean);
    if (header.length === 0) throw new AppError(`取込定義に ${field} がありません`, 500, "import_profile");
    columns[field] = { header, required: Boolean(column?.required) };
  }
  const categoryMap: ImportProfile["categoryMap"] = {};
  for (const [key, value] of Object.entries(raw.categoryMap ?? {})) {
    if (value === "sponsor" || value === "exhibit") categoryMap[key.trim().toLowerCase()] = value;
  }
  const version = Number(raw.version ?? 1);
  if (!Number.isInteger(version) || version < 1) throw new AppError("取込定義の版が不正です", 500, "import_profile");
  return {
    id: String(raw.id ?? "default"),
    version,
    label: String(raw.label ?? "標準"),
    columns,
    categoryMap,
  };
}

export const INSIGHT_SOURCES = ["scorecard", "deps.dev", "github", "licensee", "osv", "gitlab", "scancode"] as const;
export type InsightSourceId = (typeof INSIGHT_SOURCES)[number];

export type InsightSourceConfig = { enabled: boolean; concurrency: number; dailyCap: number };

export type ProjectInsightConfig = {
  cacheTtlHours: number;
  scheduleHours: number;
  backoff: { initialSeconds: number; multiplier: number; maxSeconds: number };
  failure: { consecutive: number; windowMinutes: number };
  thresholds: { scorecardDrop: number; criticalCvss: number; inactivityDays: number };
  license: { detector: "licensee" | "scancode" };
  sources: Record<InsightSourceId, InsightSourceConfig>;
};

export type ProjectReviewConfig = {
  rereview: {
    scorecardDrop: { enabled: boolean };
    criticalVulnerability: { enabled: boolean };
    inactivity: { enabled: boolean };
  };
};

function positive(value: unknown, fallback: number): number {
  const number = Number(value ?? fallback);
  if (!(number > 0)) throw new AppError(`the number must be larger than 0: ${String(value)}`, 500, "config");
  return number;
}

export function loadProjectInsightConfig(): ProjectInsightConfig {
  const raw = readMergedSettings("project-insight.yaml") as Record<string, unknown>;
  const text = JSON.stringify(raw);
  if (text.includes("rereview_trigger") || text.includes("project_insight.diff")) {
    throw new AppError("指標の収集設定に再審査の判断は書きません", 500, "insight_config");
  }
  const sourcesRaw = (raw.sources ?? {}) as Record<string, { enabled?: boolean; concurrency?: number; dailyCap?: number }>;
  const sources = {} as Record<InsightSourceId, InsightSourceConfig>;
  for (const id of INSIGHT_SOURCES) {
    const item = sourcesRaw[id] ?? {};
    const defaultOn = id !== "gitlab" && id !== "scancode";
    sources[id] = {
      enabled: item.enabled === undefined ? defaultOn : item.enabled === true,
      concurrency: Math.max(1, Math.floor(positive(item.concurrency, 1))),
      dailyCap: Math.max(1, Math.floor(positive(item.dailyCap, 1))),
    };
  }
  const backoff = (raw.backoff ?? {}) as Record<string, unknown>;
  const failure = (raw.failure ?? {}) as Record<string, unknown>;
  const thresholds = (raw.thresholds ?? {}) as Record<string, unknown>;
  const license = (raw.license ?? {}) as { detector?: string };
  const detector = license.detector ?? "licensee";
  if (detector !== "licensee" && detector !== "scancode") throw new AppError(`license.detector must be licensee or scancode: ${detector}`, 500, "config");
  return {
    cacheTtlHours: positive(raw.cacheTtlHours, 24),
    scheduleHours: positive(raw.scheduleHours, 24),
    backoff: {
      initialSeconds: positive(backoff.initialSeconds, 30),
      multiplier: positive(backoff.multiplier, 2),
      maxSeconds: positive(backoff.maxSeconds, 3600),
    },
    failure: {
      consecutive: Math.floor(positive(failure.consecutive, 5)),
      windowMinutes: Math.floor(positive(failure.windowMinutes, 60)),
    },
    thresholds: {
      scorecardDrop: positive(thresholds.scorecardDrop, 2),
      criticalCvss: positive(thresholds.criticalCvss, 9),
      inactivityDays: Math.floor(positive(thresholds.inactivityDays, 365)),
    },
    license: { detector },
    sources,
  };
}

export function loadProjectReviewConfig(): ProjectReviewConfig {
  const raw = readMergedSettings("project-review.yaml") as {
    rereview?: {
      scorecardDrop?: { enabled?: boolean };
      criticalVulnerability?: { enabled?: boolean };
      inactivity?: { enabled?: boolean };
    };
  };
  return {
    rereview: {
      scorecardDrop: { enabled: raw.rereview?.scorecardDrop?.enabled === true },
      criticalVulnerability: { enabled: raw.rereview?.criticalVulnerability?.enabled === true },
      inactivity: { enabled: raw.rereview?.inactivity?.enabled === true },
    },
  };
}

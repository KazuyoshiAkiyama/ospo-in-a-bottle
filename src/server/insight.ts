// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { defaultInsightProviders } from "../plugins/insight/providers";
import type { InsightSourceResult, ProjectInsightProvider } from "../plugins/types";
import { appendAudit } from "./audit";
import {
  loadProjectInsightConfig,
  loadProjectReviewConfig,
  type InsightSourceId,
  type ProjectInsightConfig,
  type ProjectReviewConfig,
} from "./config";
import { sql, withTransaction } from "./db";
import { recordDomainEvent } from "./domain-events";
import { AppError } from "./errors";
import { moduleEnabled } from "./modules";
import { enqueueJob, type JobView } from "./jobs";
import type { Actor } from "./types";
import { requireCapability } from "./authorize";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type InsightCondition = "scorecard_drop" | "critical_vulnerability" | "inactivity";

export type InsightWarning = { condition: InsightCondition; message: string };

export type InsightVulnerability = { id: string; severity: string; cvss: number | null };

export type InsightSnapshot = {
  repoUrl: string;
  fetchedAt: string;
  score: number | null;
  previousScore: number | null;
  license: string | null;
  licenseDetector: string | null;
  licenseNote: string;
  lastActivityAt: string | null;
  inactivityDays: number | null;
  vulnerabilities: InsightVulnerability[];
  warnings: InsightWarning[];
  sources: { id: string; ok: boolean; skipped?: boolean; error?: string }[];
};

export type CollectOptions = {
  manual?: boolean;
  now?: Date;
  providers?: ProjectInsightProvider[];
  insight?: ProjectInsightConfig;
  review?: ProjectReviewConfig;
};

export type CollectResult = {
  cached: boolean;
  failed: boolean;
  consecutive: number;
  error: string;
  snapshot: InsightSnapshot | null;
};

const slots = new Map<string, number>();
let providerOverride: ProjectInsightProvider[] | null = null;

export function useInsightProviders(providers: ProjectInsightProvider[] | null): void {
  providerOverride = providers;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withSlot<T>(source: string, limit: number, fn: () => Promise<T>): Promise<T> {
  while ((slots.get(source) ?? 0) >= limit) await sleep(20);
  slots.set(source, (slots.get(source) ?? 0) + 1);
  try {
    return await fn();
  } finally {
    slots.set(source, Math.max(0, (slots.get(source) ?? 1) - 1));
  }
}

function dayOf(now: Date): string {
  return now.toISOString().slice(0, 10);
}

async function takeDailySlot(source: string, day: string, cap: number): Promise<boolean> {
  const rows = await sql<{ calls: number }>(
    `insert into project_insight_usage (source, day, calls)
     values ($1, $2::date, 1)
     on conflict (source, day) do update
       set calls = project_insight_usage.calls + 1
       where project_insight_usage.calls < $3
     returning calls`,
    [source, day, cap],
  );
  return rows.length > 0;
}

export function detectWarnings(input: {
  score: number | null;
  previousScore: number | null;
  vulnerabilities: InsightVulnerability[];
  inactivityDays: number | null;
  thresholds: ProjectInsightConfig["thresholds"];
}): InsightWarning[] {
  const warnings: InsightWarning[] = [];
  if (input.previousScore != null && input.score != null) {
    const drop = input.previousScore - input.score;
    if (drop >= input.thresholds.scorecardDrop) {
      warnings.push({
        condition: "scorecard_drop",
        message: `Scorecard が ${input.previousScore} から ${input.score} に下がりました`,
      });
    }
  }
  const critical = input.vulnerabilities.find(
    (item) => item.severity === "CRITICAL" || (item.cvss != null && item.cvss >= input.thresholds.criticalCvss),
  );
  if (critical) {
    warnings.push({ condition: "critical_vulnerability", message: `重大な脆弱性があります（${critical.id}）` });
  }
  if (input.inactivityDays != null && input.inactivityDays >= input.thresholds.inactivityDays) {
    warnings.push({
      condition: "inactivity",
      message: `最終更新から ${input.inactivityDays} 日たっています`,
    });
  }
  return warnings;
}

function daysSince(iso: string | null, now: Date): number | null {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return null;
  return Math.floor((now.getTime() - then) / 86_400_000);
}

function asSnapshot(value: unknown): InsightSnapshot | null {
  if (!value) return null;
  let parsed: InsightSnapshot;
  try {
    parsed = typeof value === "string" ? (JSON.parse(value) as InsightSnapshot) : (value as InsightSnapshot);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.warnings)) return null;
  parsed.warnings = parsed.warnings.filter((warning) => warning && typeof warning.message === "string");
  return parsed;
}

export async function latestInsight(projectId: string): Promise<InsightSnapshot | null> {
  const rows = await sql<{ payload: unknown }>(
    `select payload from project_insight_snapshots where project_id = $1 order by fetched_at desc limit 1`,
    [projectId],
  );
  return rows[0] ? asSnapshot(rows[0].payload) : null;
}

export async function latestInsights(): Promise<Map<string, InsightSnapshot>> {
  const rows = await sql<{ project_id: string; payload: unknown }>(
    `select s.project_id, s.payload
     from project_insight_snapshots s
     where s.fetched_at = (
       select max(s2.fetched_at) from project_insight_snapshots s2 where s2.project_id = s.project_id
     )`,
  );
  const map = new Map<string, InsightSnapshot>();
  for (const row of rows) {
    const snapshot = asSnapshot(row.payload);
    if (snapshot) map.set(row.project_id, snapshot);
  }
  return map;
}

function enabledSources(config: ProjectInsightConfig): InsightSourceId[] {
  const ids: InsightSourceId[] = [];
  for (const id of ["scorecard", "deps.dev", "github", "osv", "gitlab"] as InsightSourceId[]) {
    if (config.sources[id].enabled) ids.push(id);
  }
  const detector = config.license.detector;
  if (detector === "scancode" || config.sources.licensee.enabled) {
    if (detector === "scancode") ids.push("scancode");
    else if (config.sources.licensee.enabled) ids.push("licensee");
  }
  return ids;
}

function metricOk(result: InsightSourceResult): boolean {
  return result.ok && !result.skipped;
}

export async function collectProjectInsight(projectId: string, options: CollectOptions = {}): Promise<CollectResult> {
  if (!UUID_RE.test(projectId)) throw new AppError("プロジェクトが見つかりません", 404, "not_found");
  const projects = await sql<{ id: string; repo_url: string; status: string; rereview_reason: string; name: string }>(
    "select id, repo_url, status, rereview_reason, name from projects where id = $1",
    [projectId],
  );
  const project = projects[0];
  if (!project) throw new AppError("プロジェクトが見つかりません", 404, "not_found");
  const config = options.insight ?? loadProjectInsightConfig();
  const review = options.review ?? loadProjectReviewConfig();
  const now = options.now ?? new Date();
  const previous = await latestInsight(projectId);
  if (!options.manual && previous) {
    const fresh = await sql<{ expires_at: unknown }>(
      `select expires_at from project_insight_snapshots where project_id = $1 order by fetched_at desc limit 1`,
      [projectId],
    );
    const expires = fresh[0]?.expires_at ? new Date(String(fresh[0].expires_at)).getTime() : 0;
    if (expires > now.getTime()) return { cached: true, failed: false, consecutive: 0, error: "", snapshot: previous };
  }

  const providers = new Map((options.providers ?? providerOverride ?? defaultInsightProviders()).map((provider) => [provider.id, provider]));
  const results: InsightSourceResult[] = [];
  for (const id of enabledSources(config)) {
    const provider = providers.get(id);
    if (!provider) continue;
    const allowed = await takeDailySlot(id, dayOf(now), config.sources[id].dailyCap);
    if (!allowed) {
      results.push({ source: id, ok: false, data: {}, error: "1日の上限に達しました" });
      continue;
    }
    const result = await withSlot(id, config.sources[id].concurrency, () => provider.collect({ repoUrl: project.repo_url }));
    results.push(result);
  }

  const succeeded = results.some(metricOk);
  if (!succeeded) {
    const error = results.find((item) => item.error)?.error ?? "指標を取得できませんでした";
    const failure = await recordFailure(projectId, error, now, config);
    return { cached: false, failed: true, consecutive: failure.consecutive, error, snapshot: previous };
  }

  const byId = new Map(results.map((item) => [item.source, item]));
  const scoreRaw = byId.get("scorecard")?.data.score;
  const score = typeof scoreRaw === "number" ? scoreRaw : previous?.score ?? null;
  const activity = String(byId.get("github")?.data.lastActivityAt ?? byId.get("gitlab")?.data.lastActivityAt ?? previous?.lastActivityAt ?? "") || null;
  const vulnsRaw = byId.get("osv")?.data.vulnerabilities;
  const vulnerabilities = Array.isArray(vulnsRaw) ? (vulnsRaw as InsightVulnerability[]) : previous?.vulnerabilities ?? [];
  const detector = config.license.detector;
  const licenseResult = byId.get(detector);
  const detected = typeof licenseResult?.data.license === "string" ? licenseResult.data.license : null;
  const license = detected || (typeof byId.get("deps.dev")?.data.license === "string" ? String(byId.get("deps.dev")?.data.license) : null) || previous?.license || null;
  const licenseNote = typeof licenseResult?.data.note === "string" ? licenseResult.data.note : "";
  const inactivityDays = daysSince(activity, now);
  const warnings = detectWarnings({
    score,
    previousScore: previous?.score ?? null,
    vulnerabilities,
    inactivityDays,
    thresholds: config.thresholds,
  });
  const snapshot: InsightSnapshot = {
    repoUrl: project.repo_url,
    fetchedAt: now.toISOString(),
    score,
    previousScore: previous?.score ?? null,
    license,
    licenseDetector: detector,
    licenseNote,
    lastActivityAt: activity,
    inactivityDays,
    vulnerabilities,
    warnings,
    sources: results.map((item) => ({ id: item.source, ok: item.ok, skipped: item.skipped, error: item.error })),
  };
  const expires = new Date(now.getTime() + config.cacheTtlHours * 3_600_000);
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into project_insight_snapshots (id, project_id, payload, fetched_at, expires_at)
       values ($1, $2, $3::jsonb, $4, $5)`,
      [randomUUID(), projectId, JSON.stringify(snapshot), now.toISOString(), expires.toISOString()],
    );
    await tx.query(
      `update projects set metrics = $2::jsonb, metrics_source = 'insight', metrics_fetched_at = $3 where id = $1`,
      [projectId, JSON.stringify(snapshot), now.toISOString()],
    );
    await tx.query(`delete from project_insight_failures where project_id = $1`, [projectId]);
    for (const warning of warnings) {
      await recordDomainEvent(tx, "ProjectInsightDegraded", {
        projectId,
        condition: warning.condition,
        message: warning.message,
      });
    }
    await applyRereview(tx, project, warnings, review);
  });
  return { cached: false, failed: false, consecutive: 0, error: "", snapshot };
}

async function applyRereview(
  tx: { query: <T>(text: string, params?: unknown[]) => Promise<T[]> },
  project: { id: string; status: string; rereview_reason: string },
  warnings: InsightWarning[],
  review: ProjectReviewConfig,
): Promise<void> {
  const enabled = warnings.filter((warning) => {
    if (warning.condition === "scorecard_drop") return review.rereview.scorecardDrop.enabled;
    if (warning.condition === "critical_vulnerability") return review.rereview.criticalVulnerability.enabled;
    return review.rereview.inactivity.enabled;
  });
  if (enabled.length === 0) return;
  if (project.status !== "approved" && project.status !== "rereview") return;
  const reason = enabled.map((item) => item.message).join(" ");
  if (project.status === "rereview" && project.rereview_reason.includes(reason)) return;
  await tx.query(`update projects set status = 'rereview', rereview_reason = $2 where id = $1`, [project.id, reason]);
  await appendAudit(tx, {
    entityType: "project",
    entityId: project.id,
    actorUserId: null,
    action: "rereview",
    fromStatus: project.status,
    toStatus: "rereview",
    comment: reason,
  });
  await recordDomainEvent(tx, "ProjectMarkedForRereview", { projectId: project.id, reason });
}

async function recordFailure(
  projectId: string,
  error: string,
  now: Date,
  config: ProjectInsightConfig,
): Promise<{ consecutive: number }> {
  return withTransaction(async (tx) => {
    const rows = await tx.query<{ consecutive: number; first_failed_at: unknown; reported: boolean }>(
      `select consecutive, first_failed_at, reported from project_insight_failures where project_id = $1`,
      [projectId],
    );
    const previous = rows[0];
    const consecutive = Number(previous?.consecutive ?? 0) + 1;
    const first = previous?.first_failed_at ? new Date(String(previous.first_failed_at)) : now;
    await tx.query(
      `insert into project_insight_failures (project_id, consecutive, first_failed_at, last_failed_at, reported)
       values ($1, $2, $3, $4, false)
       on conflict (project_id) do update
         set consecutive = $2, last_failed_at = $4`,
      [projectId, consecutive, first.toISOString(), now.toISOString()],
    );
    const minutes = (now.getTime() - first.getTime()) / 60_000;
    const due = consecutive >= config.failure.consecutive || minutes >= config.failure.windowMinutes;
    if (due && !previous?.reported) {
      await recordDomainEvent(tx, "ProjectInsightFetchFailed", {
        projectId,
        consecutive,
        minutes: Math.floor(minutes),
        error,
      });
      await tx.query(`update project_insight_failures set reported = true where project_id = $1`, [projectId]);
    }
    return { consecutive };
  });
}

export function backoffSeconds(consecutive: number, config = loadProjectInsightConfig()): number {
  const raw = config.backoff.initialSeconds * config.backoff.multiplier ** Math.max(0, consecutive - 1);
  return Math.min(config.backoff.maxSeconds, raw);
}

export async function requestInsightRefresh(input: { actor: Actor; projectId: string }): Promise<CollectResult> {
  requireCapability(input.actor, "insight.manage", "指標を更新する権限がありません");
  if (!UUID_RE.test(input.projectId)) throw new AppError("プロジェクトが見つかりません", 404, "not_found");
  const job = await enqueueJob("project-insight", { projectId: input.projectId, manual: true });
  if (!job.created) {
    await sql(`update jobs set payload = jsonb_set(payload, '{manual}', 'true') where id = $1 and status in ('queued', 'running')`, [job.id]);
  }
  const { getJob, runDueJobs } = await import("./jobs");
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const current = await getJob(job.id);
    if (!current || current.status === "done" || current.status === "failed") break;
    if (current.status === "queued") await runDueJobs();
    else await sleep(25);
  }
  const finished = await getJob(job.id);
  const snapshot = await latestInsight(input.projectId);
  if (finished?.status === "queued") {
    return { cached: false, failed: true, consecutive: 0, error: finished.lastError || "指標の取得を後で再試行します", snapshot };
  }
  return { cached: false, failed: false, consecutive: 0, error: "", snapshot };
}

export async function enqueueDueInsights(now = new Date()): Promise<number> {
  const rows = await sql<{ id: string }>(
    `select p.id
     from projects p
     left join project_insight_snapshots latest on latest.id = (
       select s.id from project_insight_snapshots s
       where s.project_id = p.id
       order by s.fetched_at desc
       limit 1
     )
     where p.status <> 'excluded'
       and (latest.expires_at is null or latest.expires_at <= $1)`,
    [now.toISOString()],
  );
  let created = 0;
  for (const row of rows) {
    const job = await enqueueJob("project-insight", { projectId: row.id, manual: false });
    if (job.created) created += 1;
  }
  return created;
}

export async function ensureInsightSweep(now = new Date()): Promise<void> {
  if (!moduleEnabled("requests")) return;
  const since = new Date(now.getTime() - loadProjectInsightConfig().scheduleHours * 3_600_000).toISOString();
  const recent = await sql("select 1 from jobs where kind = 'project-insight-sweep' and created_at > $1 limit 1", [since]);
  if (recent.length === 0) await enqueueJob("project-insight-sweep", { date: now.toISOString() });
}

export async function performInsightJob(job: JobView): Promise<{ deferUntil?: Date; error?: string }> {
  if (!moduleEnabled("requests")) return {};
  if (job.kind === "project-insight-sweep") {
    await enqueueDueInsights();
    return {};
  }
  if (job.kind !== "project-insight") throw new AppError("未知のジョブです", 500, "job");
  const projectId = String(job.payload.projectId ?? "");
  const result = await collectProjectInsight(projectId, { manual: job.payload.manual === true });
  if (!result.failed) return {};
  const wait = backoffSeconds(result.consecutive);
  return { deferUntil: new Date(Date.now() + wait * 1000), error: result.error };
}

export async function listInsightAlerts(): Promise<{ id: string; name: string; warnings: InsightWarning[] }[]> {
  const rows = await sql<{ id: string; name: string; payload: unknown }>(
    `select p.id, p.name, latest.payload
     from projects p
     join project_insight_snapshots latest on latest.id = (
       select s.id from project_insight_snapshots s
       where s.project_id = p.id
       order by s.fetched_at desc
       limit 1
     )
     where p.status <> 'excluded'
     order by p.name`,
  );
  return rows
    .map((row) => ({ id: row.id, name: row.name, warnings: asSnapshot(row.payload)?.warnings ?? [] }))
    .filter((item) => item.warnings.length > 0);
}

export async function seedDemoInsights(): Promise<void> {
  const now = new Date();
  const expires = new Date(now.getTime() + 24 * 3_600_000);
  const projects = await sql<{ id: string; name: string; repo_url: string }>("select id, name, repo_url from projects");
  const byName = new Map(projects.map((item) => [item.name, item]));
  const recent = new Date(now.getTime() - 12 * 86_400_000).toISOString();
  const stale = new Date(now.getTime() - 400 * 86_400_000).toISOString();
  const samples: { name: string; snapshot: Omit<InsightSnapshot, "repoUrl" | "fetchedAt"> }[] = [
    {
      name: "queue-js",
      snapshot: {
        score: 8.4,
        previousScore: 8.2,
        license: "MIT",
        licenseDetector: "licensee",
        licenseNote: "",
        lastActivityAt: recent,
        inactivityDays: 12,
        vulnerabilities: [],
        warnings: [],
        sources: [{ id: "scorecard", ok: true }, { id: "github", ok: true }, { id: "osv", ok: true }],
      },
    },
    {
      name: "needs-review",
      snapshot: {
        score: 6.1,
        previousScore: 6.0,
        license: "Apache-2.0",
        licenseDetector: "licensee",
        licenseNote: "",
        lastActivityAt: stale,
        inactivityDays: 400,
        vulnerabilities: [],
        warnings: [{ condition: "inactivity", message: "最終更新から 400 日たっています" }],
        sources: [{ id: "github", ok: true }],
      },
    },
    {
      name: "old-tool",
      snapshot: {
        score: 5.5,
        previousScore: 5.4,
        license: "GPL-3.0",
        licenseDetector: "licensee",
        licenseNote: "",
        lastActivityAt: recent,
        inactivityDays: 12,
        vulnerabilities: [{ id: "GHSA-demo-critical", severity: "CRITICAL", cvss: 9.8 }],
        warnings: [{ condition: "critical_vulnerability", message: "重大な脆弱性があります（GHSA-demo-critical）" }],
        sources: [{ id: "osv", ok: true }],
      },
    },
    {
      name: "closed-oss",
      snapshot: {
        score: 4.0,
        previousScore: 6.5,
        license: "MIT",
        licenseDetector: "licensee",
        licenseNote: "",
        lastActivityAt: recent,
        inactivityDays: 12,
        vulnerabilities: [],
        warnings: [{ condition: "scorecard_drop", message: "Scorecard が 6.5 から 4 に下がりました" }],
        sources: [{ id: "scorecard", ok: true }],
      },
    },
  ];
  for (const sample of samples) {
    const project = byName.get(sample.name);
    if (!project) continue;
    const existing = await latestInsight(project.id);
    if (existing) continue;
    const snapshot: InsightSnapshot = { ...sample.snapshot, repoUrl: project.repo_url, fetchedAt: now.toISOString() };
    await sql(
      `insert into project_insight_snapshots (id, project_id, payload, fetched_at, expires_at)
       values ($1, $2, $3::jsonb, $4, $5)`,
      [randomUUID(), project.id, JSON.stringify(snapshot), now.toISOString(), expires.toISOString()],
    );
    await sql(`update projects set metrics = $2::jsonb, metrics_source = 'insight', metrics_fetched_at = $3 where id = $1`, [
      project.id,
      JSON.stringify(snapshot),
      now.toISOString(),
    ]);
  }
}

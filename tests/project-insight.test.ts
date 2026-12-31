// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { depsDevProvider, githubProvider, licenseeProvider, osvProvider, scorecardProvider } from "../src/plugins/insight/providers";
import type { ProjectInsightProvider } from "../src/plugins/types";
import { INSIGHT_SOURCES, loadProjectInsightConfig, loadProjectReviewConfig, type ProjectInsightConfig } from "../src/server/config";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import {
  backoffSeconds,
  collectProjectInsight,
  ensureInsightSweep,
  listInsightAlerts,
  requestInsightRefresh,
  seedDemoInsights,
  useInsightProviders,
} from "../src/server/insight";
import { enqueueJob, runDueJobs } from "../src/server/jobs";
import { decideProjectTier, getProject, registerProject, seedDemoPrereview } from "../src/server/prereview";
import { actorOf, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

async function approvedProject(name = "queue-js"): Promise<string> {
  const created = await registerProject({
    actor: actorOf("sato"),
    name,
    repoUrl: `https://github.com/example/${name}`,
  });
  await decideProjectTier({ actor: actorOf("sato"), projectId: created.id, tier: "preapproved" });
  return created.id;
}

function only(id: (typeof INSIGHT_SOURCES)[number], dailyCap = 20): ProjectInsightConfig {
  const config = loadProjectInsightConfig();
  for (const key of INSIGHT_SOURCES) {
    config.sources[key] = { ...config.sources[key], enabled: key === id, dailyCap };
  }
  config.license.detector = id === "scancode" ? "scancode" : "licensee";
  return config;
}

function provider(id: string, data: Record<string, unknown>, calls: string[], ok = true): ProjectInsightProvider {
  return {
    id,
    async collect() {
      calls.push(id);
      return ok ? { source: id, ok: true, data } : { source: id, ok: false, data: {}, error: "取得できませんでした" };
    },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

test("収集設定にしきい値があり、再審査の判断は別ファイルだけにある", () => {
  const insightText = readFileSync("config/project-insight.yaml", "utf8");
  assert.equal(insightText.includes("rereview_trigger"), false);
  assert.equal(insightText.includes("project_insight.diff"), false);
  const insight = loadProjectInsightConfig();
  assert.equal(insight.thresholds.scorecardDrop, 2);
  assert.equal(insight.thresholds.criticalCvss, 9);
  assert.equal(insight.thresholds.inactivityDays, 365);
  assert.equal(insight.sources.scorecard.enabled, true);
  assert.equal(insight.sources["deps.dev"].enabled, true);
  assert.equal(insight.sources.github.enabled, true);
  assert.equal(insight.sources.licensee.enabled, true);
  assert.equal(insight.sources.osv.enabled, true);
  assert.equal(insight.sources.gitlab.enabled, false);
  assert.equal(insight.sources.scancode.enabled, false);
  assert.equal(insight.license.detector, "licensee");
  const review = loadProjectReviewConfig();
  assert.equal(review.rereview.scorecardDrop.enabled, false);
  assert.equal(review.rereview.criticalVulnerability.enabled, false);
  assert.equal(review.rereview.inactivity.enabled, false);
});

test("Scorecard と deps.dev と GitHub と OSV は決めた URL をモックで読む", async () => {
  const urls: string[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    urls.push(String(input));
    if (String(input).includes("securityscorecards")) return jsonResponse({ score: 7.5 });
    if (String(input).includes("deps.dev")) return jsonResponse({ license: "MIT" });
    if (String(input).includes("api.github.com")) return jsonResponse({ pushed_at: "2026-12-01T00:00:00Z" });
    if (String(input).includes("osv.dev")) {
      assert.equal(init?.method, "POST");
      assert.match(String(init?.body), /pkg:github\/example\/queue-js/);
      return jsonResponse({ vulns: [{ id: "GHSA-1", database_specific: { severity: "HIGH" }, severity: [{ score: "7.1" }] }] });
    }
    return jsonResponse({}, 404);
  };
  const repoUrl = "https://github.com/example/queue-js";
  assert.equal((await scorecardProvider({ fetchImpl }).collect({ repoUrl })).data.score, 7.5);
  assert.equal((await depsDevProvider({ fetchImpl }).collect({ repoUrl })).data.license, "MIT");
  assert.equal((await githubProvider({ fetchImpl }).collect({ repoUrl })).data.lastActivityAt, "2026-12-01T00:00:00Z");
  const osv = await osvProvider({ fetchImpl }).collect({ repoUrl });
  assert.deepEqual(osv.data.vulnerabilities, [{ id: "GHSA-1", severity: "HIGH", cvss: 7.1 }]);
  assert.equal(urls.includes("https://api.securityscorecards.dev/projects/github.com/example/queue-js"), true);
  assert.equal(urls.includes("https://api.deps.dev/v3/projects/github.com%2Fexample%2Fqueue-js"), true);
  assert.equal(urls.includes("https://api.github.com/repos/example/queue-js"), true);
});

test("licensee が無いときはライセンスを空のまま残す", async () => {
  const missing = await licenseeProvider({
    exec: async () => {
      throw Object.assign(new Error("missing"), { code: "ENOENT" });
    },
  }).collect({ repoUrl: "https://github.com/example/queue-js" });
  assert.equal(missing.ok, true);
  assert.equal(missing.skipped, true);
  assert.match(String(missing.data.note), /インストールされていません/);

  const found = await licenseeProvider({
    exec: async (_file, args) => (args[0] === "--version" ? "licensee 9" : JSON.stringify({ licenses: [{ spdx_id: "MIT" }] })),
    fetchImpl: async () => new Response("MIT License", { status: 200 }),
  }).collect({ repoUrl: "https://github.com/example/queue-js" });
  assert.equal(found.data.license, "MIT");
});

test("しきい値を超えた注意は warnings と ProjectInsightDegraded に残る", async () => {
  const id = await approvedProject();
  const calls: string[] = [];
  const first = await collectProjectInsight(id, {
    manual: true,
    insight: only("scorecard"),
    providers: [provider("scorecard", { score: 8 }, calls)],
  });
  assert.equal(first.snapshot?.warnings.length, 0);
  const dropped = await collectProjectInsight(id, {
    manual: true,
    insight: only("scorecard"),
    providers: [provider("scorecard", { score: 6 }, calls)],
  });
  assert.equal(dropped.snapshot?.warnings[0]?.condition, "scorecard_drop");
  const small = await collectProjectInsight(id, {
    manual: true,
    insight: only("scorecard"),
    providers: [provider("scorecard", { score: 4.2 }, calls)],
  });
  assert.equal(small.snapshot?.warnings.length, 0);

  const criticalId = await approvedProject("critical-lib");
  const critical = await collectProjectInsight(criticalId, {
    manual: true,
    insight: only("osv"),
    providers: [provider("osv", { vulnerabilities: [{ id: "GHSA-9", severity: "HIGH", cvss: 9 }] }, calls)],
  });
  assert.equal(critical.snapshot?.warnings[0]?.condition, "critical_vulnerability");
  const rated = await collectProjectInsight(criticalId, {
    manual: true,
    insight: only("osv"),
    providers: [provider("osv", { vulnerabilities: [{ id: "GHSA-c", severity: "CRITICAL", cvss: null }] }, calls)],
  });
  assert.equal(rated.snapshot?.warnings[0]?.condition, "critical_vulnerability");
  const mild = await collectProjectInsight(criticalId, {
    manual: true,
    insight: only("osv"),
    providers: [provider("osv", { vulnerabilities: [{ id: "GHSA-8", severity: "HIGH", cvss: 8.9 }] }, calls)],
  });
  assert.equal(mild.snapshot?.warnings.length, 0);

  const now = new Date("2026-12-21T00:00:00Z");
  const staleId = await approvedProject("stale-lib");
  const stale = await collectProjectInsight(staleId, {
    manual: true,
    now,
    insight: only("github"),
    providers: [provider("github", { lastActivityAt: "2025-12-21T00:00:00Z" }, calls)],
  });
  assert.equal(stale.snapshot?.inactivityDays, 365);
  assert.equal(stale.snapshot?.warnings[0]?.condition, "inactivity");
  const recent = await collectProjectInsight(staleId, {
    manual: true,
    now,
    insight: only("github"),
    providers: [provider("github", { lastActivityAt: "2025-12-22T00:00:00Z" }, calls)],
  });
  assert.equal(recent.snapshot?.inactivityDays, 364);
  assert.equal(recent.snapshot?.warnings.length, 0);

  const events = await sql<{ payload: { condition?: string } }>(
    "select payload from domain_events where event = 'ProjectInsightDegraded' order by occurred_at",
  );
  const conditions = events.map((row) => row.payload.condition);
  assert.equal(conditions.includes("scorecard_drop"), true);
  assert.equal(conditions.includes("critical_vulnerability"), true);
  assert.equal(conditions.includes("inactivity"), true);
});

test("注意は既定では再審査にせず、設定をオンにすると再審査にする", async () => {
  const id = await approvedProject();
  const calls: string[] = [];
  await collectProjectInsight(id, {
    manual: true,
    insight: only("osv"),
    providers: [provider("osv", { vulnerabilities: [{ id: "GHSA-9", severity: "CRITICAL", cvss: 9.8 }] }, calls)],
  });
  const kept = await getProject(actorOf("sato"), id);
  assert.equal(kept.status, "approved");
  assert.equal(kept.warnings[0]?.condition, "critical_vulnerability");
  const review = loadProjectReviewConfig();
  review.rereview.criticalVulnerability.enabled = true;
  await collectProjectInsight(id, {
    manual: true,
    insight: only("osv"),
    review,
    providers: [provider("osv", { vulnerabilities: [{ id: "GHSA-9", severity: "CRITICAL", cvss: 9.8 }] }, calls)],
  });
  const flagged = await getProject(actorOf("sato"), id);
  assert.equal(flagged.status, "rereview");
  assert.match(flagged.rereviewReason, /重大な脆弱性/);
});

test("キャッシュと 1 日の上限は取得を止める", async () => {
  const id = await approvedProject();
  const calls: string[] = [];
  const providers = [provider("scorecard", { score: 7 }, calls)];
  const config = only("scorecard", 1);
  const first = await collectProjectInsight(id, { insight: config, providers });
  assert.equal(first.cached, false);
  const second = await collectProjectInsight(id, { insight: config, providers });
  assert.equal(second.cached, true);
  assert.equal(calls.length, 1);
  const capped = await collectProjectInsight(id, { manual: true, insight: config, providers });
  assert.equal(capped.failed, true);
  assert.match(capped.error, /上限/);
  assert.equal(calls.length, 1);
});

test("取得失敗が 5 回続くか 60 分続くと ProjectInsightFetchFailed を書く", async () => {
  const id = await approvedProject();
  const calls: string[] = [];
  const providers = [provider("scorecard", {}, calls, false)];
  const config = only("scorecard");
  for (let index = 0; index < 4; index += 1) {
    const result = await collectProjectInsight(id, { manual: true, insight: config, providers });
    assert.equal(result.failed, true);
  }
  let events = await sql<{ n: number }>("select count(*)::int as n from domain_events where event = 'ProjectInsightFetchFailed'");
  assert.equal(Number(events[0]?.n), 0);
  await collectProjectInsight(id, { manual: true, insight: config, providers });
  events = await sql<{ n: number }>("select count(*)::int as n from domain_events where event = 'ProjectInsightFetchFailed'");
  assert.equal(Number(events[0]?.n), 1);
  await collectProjectInsight(id, { manual: true, insight: config, providers });
  events = await sql<{ n: number }>("select count(*)::int as n from domain_events where event = 'ProjectInsightFetchFailed'");
  assert.equal(Number(events[0]?.n), 1);

  const other = await approvedProject("slow-lib");
  const start = new Date("2026-01-01T00:00:00Z");
  await collectProjectInsight(other, { manual: true, now: start, insight: config, providers });
  await collectProjectInsight(other, {
    manual: true,
    now: new Date(start.getTime() + 60 * 60 * 1000),
    insight: config,
    providers,
  });
  const windowed = await sql<{ n: number }>(
    "select count(*)::int as n from domain_events where event = 'ProjectInsightFetchFailed' and payload->>'projectId' = $1",
    [other],
  );
  assert.equal(Number(windowed[0]?.n), 1);
});

test("失敗した指標ジョブは待ち時間のあと再試行し、申請者は更新できない", async () => {
  const id = await approvedProject();
  const calls: string[] = [];
  useInsightProviders([provider("scorecard", {}, calls, false)]);
  try {
    const job = await enqueueJob("project-insight", { projectId: id, manual: true });
    const again = await enqueueJob("project-insight", { projectId: id, manual: true });
    assert.equal(again.id, job.id);
    await runDueJobs();
    const row = await sql<{ status: string; run_at: string }>("select status, run_at from jobs where id = $1", [job.id]);
    assert.equal(row[0]?.status, "queued");
    assert.equal(new Date(row[0]!.run_at).getTime() > Date.now(), true);
    assert.equal(calls.length > 0, true);
  } finally {
    useInsightProviders(null);
  }
  assert.equal(backoffSeconds(1), 30);
  assert.equal(backoffSeconds(2), 60);
  assert.equal(backoffSeconds(8), 3600);
  await assert.rejects(
    () => requestInsightRefresh({ actor: actorOf("tanaka"), projectId: id }),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
});

test("デモの指標は健全なプロジェクトと注意のあるプロジェクトを両方出す", async () => {
  await seedDemoPrereview();
  await seedDemoInsights();
  const alerts = await listInsightAlerts();
  const names = alerts.map((item) => item.name);
  assert.equal(names.includes("queue-js"), false);
  assert.equal(names.includes("needs-review"), true);
  assert.equal(names.includes("old-tool"), true);
  const healthy = await sql<{ id: string }>("select id from projects where name = 'queue-js'");
  const view = await getProject(actorOf("sato"), healthy[0]!.id);
  assert.equal(view.warnings.length, 0);
  assert.equal(view.insight?.score, 8.4);
  const stale = await sql<{ id: string }>("select id from projects where name = 'needs-review'");
  const warned = await getProject(actorOf("sato"), stale[0]!.id);
  assert.equal(warned.warnings[0]?.condition, "inactivity");
  assert.equal(warned.status, "approved");
});

test("期限切れの指標は SKIP LOCKED の列から取り直す", async () => {
  const id = await approvedProject();
  await sql(
    `insert into project_insight_snapshots (id, project_id, payload, fetched_at, expires_at)
     values ($1, $2, $3::jsonb, now() - interval '2 days', now() - interval '1 day')`,
    ["cccccccc-cccc-4ccc-8ccc-cccccccccccc", id, JSON.stringify({ warnings: [], score: 1 })],
  );
  const { enqueueDueInsights } = await import("../src/server/insight");
  assert.equal(await enqueueDueInsights(), 1);
  const queued = await sql<{ kind: string }>("select kind from jobs where status = 'queued'");
  assert.equal(queued.some((row) => row.kind === "project-insight"), true);
});

test("定期の収集は、再起動しても間隔ごとに1回だけ予約される", async () => {
  const count = async () => Number((await sql<{ n: number }>("select count(*) as n from jobs where kind = 'project-insight-sweep'"))[0]?.n);
  await ensureInsightSweep();
  await ensureInsightSweep();
  assert.equal(await count(), 1);
  await ensureInsightSweep(new Date(Date.now() + (loadProjectInsightConfig().scheduleHours + 1) * 3_600_000));
  assert.equal(await count(), 2);
});

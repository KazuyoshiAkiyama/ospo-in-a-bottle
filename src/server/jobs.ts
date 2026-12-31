// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { manifests, type ModuleId } from "../../modules/manifests";
import { sql, withTransaction, type Queryable } from "./db";
import { moduleEnabled } from "./modules";

export type JobView = {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  status: string;
  lastError: string;
};

type JobRow = {
  id: string;
  kind: string;
  payload: unknown;
  status: string;
  last_error: string;
};

function payloadOf(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  if (value && typeof value === "object") return value as Record<string, unknown>;
  return {};
}

function view(row: JobRow): JobView {
  return { id: row.id, kind: row.kind, payload: payloadOf(row.payload), status: row.status, lastError: row.last_error };
}

async function findOpenJob(kind: string, payload: Record<string, unknown>): Promise<string | null> {
  if (kind === "yearly-archive") {
    const rows = await sql<{ id: string }>(
      `select id from jobs
       where kind = 'yearly-archive' and payload->>'fiscalYear' = $1 and status in ('queued', 'running')
       limit 1`,
      [String(payload.fiscalYear)],
    );
    return rows[0]?.id ?? null;
  }
  if (kind === "audit-digest" || kind === "project-insight-sweep") {
    const rows = await sql<{ id: string }>(
      `select id from jobs
       where kind = $1 and payload->>'date' = $2 and status in ('queued', 'running', 'done')
       limit 1`,
      [kind, String(payload.date)],
    );
    return rows[0]?.id ?? null;
  }
  if (kind === "project-insight") {
    const rows = await sql<{ id: string }>(
      `select id from jobs
       where kind = 'project-insight' and payload->>'projectId' = $1 and status in ('queued', 'running')
       limit 1`,
      [String(payload.projectId)],
    );
    return rows[0]?.id ?? null;
  }
  return null;
}

export async function enqueueJob(
  kind: string,
  payload: Record<string, unknown>,
  db: Queryable = { query: sql },
): Promise<{ id: string; created: boolean }> {
  const existing = await findOpenJob(kind, payload);
  if (existing) return { id: existing, created: false };
  const id = randomUUID();
  try {
    await db.query(`insert into jobs (id, kind, payload, status) values ($1, $2, $3::jsonb, 'queued')`, [id, kind, JSON.stringify(payload)]);
    return { id, created: true };
  } catch (error) {
    const again = await findOpenJob(kind, payload);
    if (again) return { id: again, created: false };
    throw error;
  }
}

export async function getJob(id: string): Promise<JobView | null> {
  const rows = await sql<JobRow>("select id, kind, payload, status, last_error from jobs where id = $1", [id]);
  return rows[0] ? view(rows[0]) : null;
}

export async function claimNextJob(): Promise<JobView | null> {
  return withTransaction(async (tx) => {
    await tx.query(
      `update jobs
       set status = 'failed', last_error = '時間内に終わらなかったため止めました', finished_at = now()
       where status = 'running' and locked_at < now() - interval '15 minutes' and attempts >= 3`,
    );
    await tx.query(
      `update jobs
       set status = 'queued', locked_at = null
       where status = 'running' and locked_at < now() - interval '15 minutes' and attempts < 3`,
    );
    const picked = await tx.query<{ id: string }>(
      `select id from jobs
       where status = 'queued' and run_at <= now()
       order by created_at
       for update skip locked
       limit 1`,
    );
    const id = picked[0]?.id;
    if (!id) return null;
    const rows = await tx.query<JobRow>(
      `update jobs
       set status = 'running', locked_at = now(), attempts = attempts + 1
       where id = $1
       returning id, kind, payload, status, last_error`,
      [id],
    );
    return rows[0] ? view(rows[0]) : null;
  });
}

export async function finishJob(id: string): Promise<void> {
  await sql("update jobs set status = 'done', finished_at = now(), last_error = '' where id = $1", [id]);
}

export async function failJob(id: string, message: string): Promise<void> {
  await sql("update jobs set status = 'failed', finished_at = now(), last_error = $2 where id = $1", [id, message.slice(0, 500)]);
}

export async function deferJob(id: string, runAt: Date, message: string): Promise<void> {
  await sql(
    `update jobs set status = 'queued', run_at = $2, locked_at = null, last_error = $3, finished_at = null where id = $1`,
    [id, runAt.toISOString(), message.slice(0, 500)],
  );
}

const CORE_JOBS: Record<string, ModuleId> = { "cfp-reminder-sweep": "cfp", "project-insight": "requests", "project-insight-sweep": "requests" };

export async function runDueJobs(limit = 5): Promise<number> {
  let ran = 0;
  try {
    const { ensureCfpReminderSweep } = await import("./cfp");
    await ensureCfpReminderSweep();
  } catch {}
  for (let index = 0; index < limit; index += 1) {
    const job = await claimNextJob();
    if (!job) break;
    try {
      const { moduleServices } = await import("../../modules/services");
      const owner = manifests.find(({ id }) => moduleServices[id]?.jobs?.[job.kind]);
      const step = owner && moduleServices[owner.id]?.jobs?.[job.kind];
      const module = owner?.id ?? CORE_JOBS[job.kind];
      if (module && !moduleEnabled(module)) {
        await step?.cancel?.(job.payload);
        await sql("delete from jobs where id = $1", [job.id]);
      } else if (step) {
        await step.run(job.payload);
        await finishJob(job.id);
      } else if (job.kind === "project-insight" || job.kind === "project-insight-sweep") {
        const { performInsightJob } = await import("./insight");
        const outcome = await performInsightJob(job);
        if (outcome.deferUntil) await deferJob(job.id, outcome.deferUntil, outcome.error ?? "");
        else await finishJob(job.id);
      } else if (job.kind === "cfp-reminder-sweep") {
        const { runCfpReminderSweep } = await import("./cfp");
        await runCfpReminderSweep(typeof job.payload.date === "string" ? job.payload.date : undefined);
        await finishJob(job.id);
      } else {
        const { performJob } = await import("./archive");
        await performJob(job);
        await finishJob(job.id);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "ジョブに失敗しました";
      await failJob(job.id, message);
    }
    ran += 1;
  }
  return ran;
}

export async function doneOrTriedWithinAnHour(kind: string, date: string, now = new Date()): Promise<boolean> {
  const rows = await sql(
    `select 1 from jobs where kind = $1 and payload->>'date' = $2 and (status <> 'failed' or created_at > $3) limit 1`,
    [kind, date, new Date(now.getTime() - 3_600_000).toISOString()],
  );
  return rows.length > 0;
}

export async function scheduleRecurringJobs(): Promise<void> {
  const { ensureAuditDigests } = await import("./archive");
  const { ensureInsightSweep } = await import("./insight");
  await ensureAuditDigests();
  await ensureInsightSweep();
  await scheduleModuleJobs();
}

export async function scheduleModuleJobs(now = new Date()): Promise<void> {
  const { moduleServices } = await import("../../modules/services");
  for (const { id } of manifests) {
    if (!moduleEnabled(id)) continue;
    for (const [kind, { everyHours }] of Object.entries(moduleServices[id]?.jobs ?? {})) {
      if (!everyHours) continue;
      const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
      await sql(
        `insert into jobs (id, kind, payload, status, created_at)
         select $1, $2, '{}', 'queued', $3
         where not exists (
           select 1 from jobs
           where kind = $2 and (status in ('queued', 'running') or created_at > case status when 'failed' then $4 else $5 end)
         )`,
        [randomUUID(), kind, now.toISOString(), hoursAgo(1), hoursAgo(everyHours)],
      );
    }
  }
}

let loopStarted = false;

export function startJobLoop(): void {
  if (loopStarted) return;
  loopStarted = true;
  const timer = setInterval(() => {
    scheduleRecurringJobs()
      .then(() => runDueJobs())
      .catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : "job failed");
      });
  }, 30_000);
  timer.unref();
}

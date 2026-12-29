// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { readyDatabase } from "./db";
import { seedDemoIfEmpty } from "./demo-seed";
import { syncRoles } from "./roles";
import { renameDemoUsers, sanitizeOwnerDisplayNames } from "./users";
import { ensureDefaultSettings } from "./settings";

let started: Promise<void> | null = null;

function building(): boolean {
  return process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
}

export function ensureBootstrapped(): Promise<void> {
  if (building()) return Promise.resolve();
  started ??= bootstrap().catch((error: unknown) => {
    started = null;
    throw error;
  });
  return started;
}

async function bootstrap(): Promise<void> {
  await readyDatabase();
  await syncRoles();
  await ensureDefaultSettings();
  await seedDemoIfEmpty();
  await renameDemoUsers();
  await sanitizeOwnerDisplayNames();
  const { ensureDemoQualificationProfiles } = await import("./qualification-profile");
  await ensureDemoQualificationProfiles();
  const { ensureDailyAuditDigest } = await import("./archive");
  const { runDueJobs, startJobLoop } = await import("./jobs");
  await ensureDailyAuditDigest();
  const { demoSeedEnabled } = await import("./demo-seed");
  if (demoSeedEnabled()) {
    const { seedDemoInsights, ensureInsightSweep } = await import("./insight");
    await seedDemoInsights();
    await ensureInsightSweep();
  }
  const { ensureStarterArticles } = await import("./article-seed");
  await ensureStarterArticles();
  startJobLoop();
  await runDueJobs();
}

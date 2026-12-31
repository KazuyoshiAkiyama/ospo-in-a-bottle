// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { readAllConfig } from "./config-check";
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
  readAllConfig();
  await readyDatabase();
  await syncRoles();
  await ensureDefaultSettings();
  await seedDemoIfEmpty();
  await renameDemoUsers();
  await sanitizeOwnerDisplayNames();
  const { ensureDemoQualificationProfiles } = await import("./qualification-profile");
  await ensureDemoQualificationProfiles();
  const { storeLocalArchives } = await import("./archive");
  const { runDueJobs, scheduleRecurringJobs, startJobLoop } = await import("./jobs");
  await storeLocalArchives();
  await scheduleRecurringJobs();
  const { demoSeedEnabled } = await import("./demo-seed");
  if (demoSeedEnabled()) {
    const { seedDemoInsights } = await import("./insight");
    await seedDemoInsights();
  }
  const { ensureStarterArticles } = await import("./article-seed");
  await ensureStarterArticles();
  startJobLoop();
  void runDueJobs().catch((error: unknown) => console.error(error instanceof Error ? error.message : "job failed"));
}

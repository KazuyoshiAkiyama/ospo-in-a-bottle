// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { checkIdentityProvider } from "../plugins/auth/oidc";
import { readAllConfig } from "./config-check";
import { readyDatabase } from "./db";
import { manifests } from "../../modules/manifests";
import { moduleEnabled } from "./modules";
import { seedDemoIfEmpty } from "./demo-seed";
import { ensureCourses } from "./training-courses";
import { reportMissingFiles } from "./training-files";
import { syncRoles } from "./roles";
import { renameDemoUsers } from "./users";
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
  await checkIdentityProvider();
  await readyDatabase();
  await syncRoles();
  await ensureDefaultSettings();
  await seedDemoIfEmpty();
  await ensureCourses();
  await reportMissingFiles();
  await renameDemoUsers();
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
  const { moduleServices } = await import("../../modules/services");
  for (const { id } of manifests) if (moduleEnabled(id)) await moduleServices[id]?.start?.();
  startJobLoop();
  void runDueJobs().catch((error: unknown) => console.error(error instanceof Error ? error.message : "job failed"));
}

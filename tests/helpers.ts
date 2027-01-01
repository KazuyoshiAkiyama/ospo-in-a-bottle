// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Actor } from "../src/server/types";
import { createApplication, getApplication, transitionApplication } from "../src/server/applications";
import { loadSettingsFile } from "../src/server/config";
import { readyDatabase, sql } from "../src/server/db";
import { showEveryStage } from "../src/server/demo-seed";
import { currentFiscalYear } from "../src/server/fiscal";
import { syncRoles } from "../src/server/roles";
import { ensureDefaultSettings, getSettings, updateSettings } from "../src/server/settings";
import { seedDemoTraining } from "../src/server/training";
import { actorOf, DEMO_USERS, insertDemoUsers } from "../src/server/users";

export { actorOf };

export async function resetDb(): Promise<void> {
  await readyDatabase();
  await sql("pragma foreign_keys = OFF");
  for (const table of [
    "project_insight_snapshots",
    "project_insight_failures",
    "project_insight_usage",
    "archive_contents",
    "archive_objects",
    "jobs",
    "notifications",
    "audit_events",
    "contribution_notifications",
    "community_reports",
    "community_reactions",
    "community_thread_state",
    "community_posts",
    "tickets",
    "blog_mail_deliveries",
    "blog_mailings",
    "blog_subscriptions",
    "articles",
    "qualification_accounts",
    "qualifications",
    "projects",
    "domain_events",
    "training_records",
    "training_signups",
    "training_sessions",
    "training_uploads",
    "training_files",
    "training_course_versions",
    "training_courses",
    "cfp_reminders",
    "cfp_comments",
    "cfp_shares",
    "cfp_drafts",
    "speaker_profiles",
    "application_versions",
    "applications",
    "events",
    "amounts",
    "amount_imports",
    "mcp_token_capabilities",
    "mcp_tokens",
    "viewer_actors",
    "sessions",
    "oidc_states",
    "user_identities",
    "app_owner",
    "user_roles",
    "user_role_assignments",
    "user_capabilities",
    "role_capabilities",
    "roles",
    "capabilities",
    "users",
  ]) {
    await sql(`delete from ${table}`);
  }
  await sql("pragma foreign_keys = ON");
  await sql("update audit_chain set last_hash = 'GENESIS' where id = 1");
  await ensureDefaultSettings();
  const defaults = loadSettingsFile();
  await updateSettings({ ...defaults, demoMode: true });
  await showEveryStage();
  await syncRoles();
  await insertDemoUsers();
  await seedDemoTraining();
}

export async function fiscalYearNow(): Promise<number> {
  const settings = await getSettings();
  return currentFiscalYear(new Date(), settings.fiscalYearStartMonth);
}

export function publication(overrides: Record<string, unknown> = {}) {
  return {
    title: "社内CLIの公開",
    projectName: "desk-cli",
    repositoryUrl: "https://example.com/desk-cli",
    license: "MIT",
    description: "社名の出ない部分だけを公開します。",
    purpose: "同じ作業の繰り返しを減らすためです。",
    containsCompanyCode: true,
    thirdPartyCode: "dependency",
    confidentialClear: true,
    copyrightClear: true,
    patentClear: true,
    plannedDate: "2026-12-01",
    ...overrides,
  };
}

export function contribution(overrides: Record<string, unknown> = {}) {
  return {
    title: "不具合修正を上流へ出す",
    projectName: "queue-js",
    repositoryUrl: "https://example.com/queue-js",
    contributionType: "bugfix",
    description: "接続断のときに短く再試行するパッチです。",
    purpose: "夜間バッチの手戻りを減らすためです。",
    estimatedHours: 4,
    claDcoConfirmed: true,
    confidentialClear: true,
    ...overrides,
  };
}

export async function approveAll(applicationId: string): Promise<void> {
  const approvers = { manager_review: "suzuki", ospo_review: "sato", legal_review: "takahashi" } as const;
  for (;;) {
    const { status, lockVersion } = await getApplication(actorOf("yamada"), applicationId);
    if (!(status in approvers)) return;
    await transitionApplication({ actor: actorOf(approvers[status as keyof typeof approvers]), applicationId, action: "approve", lockVersion });
  }
}

export async function grantBlanket(actor: Actor, repositoryUrl: string): Promise<string> {
  const data = { title: "包括申請", repositoryUrl, scope: "不具合の修正", purpose: "業務で使うためです。" };
  const { id } = await createApplication({ actor, type: "blanket_contribution", fiscalYear: await fiscalYearNow(), submit: true, data, managerId: DEMO_USERS.suzuki.id });
  await approveAll(id);
  return id;
}

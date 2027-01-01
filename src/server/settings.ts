// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { isEventType } from "../shared/app-types";
import { sql } from "./db";
import { AppError } from "./errors";
import { educationFrom, eventsFrom, loadSettingsFile, prereviewFrom, resolveDemoMode, validateSettings } from "./config";
import type { AppType, EducationSettings, EventSettings, Policy, PrereviewSettings, StoredSettings } from "./types";

type SettingsRow = {
  retention_years: number;
  fiscal_year_start_month: number;
  require_manager_approval: boolean;
  require_legal_for_publication: boolean;
  contribution_simple_route: boolean;
  demo_mode: boolean;
  extra: unknown;
};

function readExtra(value: unknown): { education?: Partial<EducationSettings>; prereview?: Partial<PrereviewSettings>; events?: Partial<EventSettings> } {
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return {};
    }
  }
  if (!parsed || typeof parsed !== "object") return {};
  return parsed as { education?: Partial<EducationSettings>; prereview?: Partial<PrereviewSettings>; events?: Partial<EventSettings> };
}

function mapSettings(row: SettingsRow): StoredSettings {
  const extra = readExtra(row.extra);
  return {
    retentionYears: Number(row.retention_years),
    fiscalYearStartMonth: Number(row.fiscal_year_start_month),
    requireManagerApproval: Boolean(row.require_manager_approval),
    requireLegalForPublication: Boolean(row.require_legal_for_publication),
    contributionSimpleRoute: Boolean(row.contribution_simple_route),
    demoMode: resolveDemoMode(Boolean(row.demo_mode)),
    education: educationFrom(extra.education),
    prereview: prereviewFrom(extra.prereview),
    events: eventsFrom(extra.events),
  };
}

export async function ensureDefaultSettings(): Promise<void> {
  const defaults = loadSettingsFile();
  await sql(
    `insert into settings (
      id, retention_years, fiscal_year_start_month, require_manager_approval, require_legal_for_publication, contribution_simple_route, demo_mode, extra
    ) values (1, $1, $2, $3, $4, $5, $6, $7::jsonb)
    on conflict (id) do nothing`,
    [
      defaults.retentionYears,
      defaults.fiscalYearStartMonth,
      defaults.requireManagerApproval,
      defaults.requireLegalForPublication,
      defaults.contributionSimpleRoute,
      resolveDemoMode(defaults.demoMode),
      JSON.stringify({ education: defaults.education, prereview: defaults.prereview, events: defaults.events }),
    ],
  );
}

export async function getSettings(): Promise<StoredSettings> {
  await ensureDefaultSettings();
  const rows = await sql<SettingsRow>("select * from settings where id = 1");
  if (!rows[0]) throw new AppError("設定を読めません", 503, "settings");
  return mapSettings(rows[0]);
}

export async function updateSettings(next: StoredSettings): Promise<StoredSettings> {
  next = { ...next, demoMode: resolveDemoMode(next.demoMode) };
  validateSettings(next);
  await sql(
    `update settings set
      retention_years = $1,
      fiscal_year_start_month = $2,
      require_manager_approval = $3,
      require_legal_for_publication = $4,
      contribution_simple_route = $5,
      demo_mode = $6,
      extra = $7::jsonb,
      updated_at = now()
    where id = 1`,
    [
      next.retentionYears,
      next.fiscalYearStartMonth,
      next.requireManagerApproval,
      next.requireLegalForPublication,
      next.contributionSimpleRoute,
      next.demoMode,
      JSON.stringify({ education: next.education, prereview: next.prereview, events: next.events }),
    ],
  );
  return getSettings();
}

export function policyFor(type: AppType, settings: StoredSettings): Policy {
  if (isEventType(type)) {
    return {
      managerRequired: settings.events.managerApproval,
      legalRequired: settings.events.legalDefault || (type === "sponsorship" && settings.events.requireLegalForSponsorship),
      closesByReport: true,
    };
  }
  return {
    managerRequired: settings.requireManagerApproval,
    legalRequired: type === "publication" ? settings.requireLegalForPublication : type === "contribution" && !settings.contributionSimpleRoute,
  };
}

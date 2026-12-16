import { sql } from "./db";
import { loadSettingsFile, resolveDemoMode, validateSettings } from "./config";
import type { AppType, Policy, StoredSettings } from "./types";

type SettingsRow = {
  retention_years: number;
  fiscal_year_start_month: number;
  require_manager_approval: boolean;
  require_legal_for_publication: boolean;
  contribution_simple_route: boolean;
  demo_mode: boolean;
};

function mapSettings(row: SettingsRow): StoredSettings {
  return {
    retentionYears: Number(row.retention_years),
    fiscalYearStartMonth: Number(row.fiscal_year_start_month),
    requireManagerApproval: Boolean(row.require_manager_approval),
    requireLegalForPublication: Boolean(row.require_legal_for_publication),
    contributionSimpleRoute: Boolean(row.contribution_simple_route),
    demoMode: resolveDemoMode(row.demo_mode !== false),
  };
}

export async function ensureDefaultSettings(): Promise<void> {
  const defaults = loadSettingsFile();
  await sql(
    `insert into settings (
      id, retention_years, fiscal_year_start_month, require_manager_approval, require_legal_for_publication, contribution_simple_route, demo_mode
    ) values (1, $1, $2, $3, $4, $5, $6)
    on conflict (id) do nothing`,
    [
      defaults.retentionYears,
      defaults.fiscalYearStartMonth,
      defaults.requireManagerApproval,
      defaults.requireLegalForPublication,
      defaults.contributionSimpleRoute,
      resolveDemoMode(defaults.demoMode),
    ],
  );
}

export async function getSettings(): Promise<StoredSettings> {
  await ensureDefaultSettings();
  const rows = await sql<SettingsRow>("select * from settings where id = 1");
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
      updated_at = now()
    where id = 1`,
    [
      next.retentionYears,
      next.fiscalYearStartMonth,
      next.requireManagerApproval,
      next.requireLegalForPublication,
      next.contributionSimpleRoute,
      next.demoMode,
    ],
  );
  return getSettings();
}

export function policyFor(type: AppType, settings: StoredSettings): Policy {
  return {
    managerRequired: settings.requireManagerApproval,
    legalRequired: type === "publication" ? settings.requireLegalForPublication : !settings.contributionSimpleRoute,
  };
}

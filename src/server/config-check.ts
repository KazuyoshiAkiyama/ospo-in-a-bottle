// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { existsSync } from "node:fs";
import path from "node:path";
import { getArchiveTarget, getNotifier } from "../plugins";
import { secureUrl } from "../plugins/auth/oidc";
import {
  loadAllWorkflows,
  loadAuthFile,
  loadExportTemplate,
  loadForm,
  loadImportProfile,
  loadInquiryCategories,
  loadProjectInsightConfig,
  loadProjectReviewConfig,
  loadQualificationCatalog,
  loadRolesFile,
  loadSettingsFile,
  loadTicketConversion,
  loadWorkflow,
  resolveDemoMode,
  WORKFLOW_TYPES,
} from "./config";
import { orgProblems, readMergedSettings, readOrgSettings, replaceableFile } from "./config-files";
import { NOTICE_TYPES, noticeGaps } from "./notice-route";
import { checkDependencies, loadModules } from "./modules";
import { compileForm } from "./forms";
import { loadSite } from "./site";

const READERS: [string, () => unknown][] = [
  ["settings.yaml", loadSettingsFile],
  ["site.yaml", loadSite],
  ["auth.yaml", checkSignIn],
  ["plugins.yaml", refuseOldKeys],
  ["plugins.yaml", () => oldKeys().length > 0 || getNotifier()],
  ["plugins.yaml", () => oldKeys().length > 0 || getArchiveTarget()],
  ["plugins.yaml", () => oldKeys().length > 0 || checkDependencies(loadModules())],
  ["roles.yaml", loadRolesFile],
  ["ticket-conversion.yaml", loadTicketConversion],
  ["qualification.yaml", loadQualificationCatalog],
  ["inquiry-categories.yaml", loadInquiryCategories],
  ["templates/export.yaml", checkTemplates],
  ["import-profiles/default.yaml", loadImportProfile],
  ["project-insight.yaml", loadProjectInsightConfig],
  ["project-review.yaml", loadProjectReviewConfig],
  ["workflows", checkWorkflows],
];

const OLD_KEYS = { features: "modules", notifier: "adapters.notifier", archive: "adapters.archive" };

function oldKeys(): string[] {
  const file = readMergedSettings("plugins.yaml");
  return Object.entries(OLD_KEYS).filter(([old]) => old in file).map(([old, now]) => `${old} is now ${now}. Move the values there, in org/config/plugins.yaml`);
}

function refuseOldKeys(): void {
  const errors = oldKeys();
  if (errors.length > 0) throw new Error(errors.join("\n"));
}

function checkSignIn(): void {
  const { provider, oidc } = loadAuthFile();
  const org = readOrgSettings("auth.yaml");
  if (org && !org.provider) throw new Error("provider is missing. Write provider: oidc");
  if (provider !== "oidc") {
    if (oidc.issuer || oidc.clientId) throw new Error("provider is dev, but the oidc values are set. Write provider: oidc");
    if (process.env[oidc.clientSecretEnv]?.trim()) throw new Error(`${oidc.clientSecretEnv} is set, but provider is dev. Write provider: oidc in org/config/auth.yaml`);
    if (process.env.OSPO_IN_CONTAINER === "1" && !org && !process.env.DEV_LOGIN_PASSWORD?.trim() && !resolveDemoMode(false)) {
      throw new Error("org/config/auth.yaml is missing, so nobody can sign in. Write it with provider: oidc");
    }
    return;
  }
  const errors = [];
  if (!oidc.clientId) errors.push("oidc.clientId is empty");
  if (!URL.canParse(oidc.issuer)) errors.push(`oidc.issuer must be a URL like https://idp.example.com: ${oidc.issuer}`);
  else if (!secureUrl(new URL(oidc.issuer))) errors.push(`oidc.issuer must start with https: ${oidc.issuer}`);
  if (errors.length > 0) throw new Error(errors.join("\n"));
}

function checkTemplates(): void {
  const { excel, word } = loadExportTemplate();
  const missing = [excel, word].find((name) => !existsSync(replaceableFile(path.join("templates", name))));
  if (missing) throw new Error(`templates/${missing} does not exist`);
}

function checkWorkflows(): void {
  const workflows = loadAllWorkflows();
  for (const type of WORKFLOW_TYPES) {
    const count = workflows.filter((workflow) => workflow.applicationType === type).length;
    if (count !== 1) throw new Error(`${count} files have applicationType ${type}, and 1 is needed`);
  }
  for (const { applicationType, form, transitions } of workflows) {
    if (transitions.length === 0) throw new Error(`the workflow of ${applicationType} has no transitions`);
    if (applicationType === "qualification") continue;
    try {
      compileForm(loadForm(form));
    } catch (error) {
      throw new Error(`the form ${form} of ${applicationType}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

function noticeWarnings(): string[] {
  if (!loadSettingsFile().prereview.fastRouteEnabled) return [];
  return (Object.keys(NOTICE_TYPES) as (keyof typeof NOTICE_TYPES)[]).flatMap((type) => {
    const workflow = loadWorkflow(type);
    const gaps = noticeGaps(workflow, loadForm(workflow.form));
    return gaps.length > 0 ? [`${type} requests always need approval, because your workflow or form lacks ${gaps.join(", ")}`] : [];
  });
}

function baseUrlProblem(): string[] {
  const value = process.env.APP_BASE_URL?.trim();
  if (!value || (/^https?:\/\/[^/\\?#@]+$/i.test(value) && URL.canParse(value))) return [];
  return [`APP_BASE_URL must be an address like https://ospo.example.com, without a slash or a path at the end: ${value}`];
}

export function readAllConfig(): string[] {
  const { errors, warnings } = orgProblems();
  errors.push(...baseUrlProblem());
  for (const [name, read] of READERS) {
    try {
      read();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(...message.split("\n").map((line) => `config/${name}: ${line}`));
    }
  }
  if (errors.length === 0) warnings.push(...noticeWarnings());
  for (const warning of warnings) console.warn(warning);
  if (errors.length > 0) throw new Error([...new Set(errors)].join("\n"));
  return warnings;
}

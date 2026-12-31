// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { getArchiveTarget, getNotifier } from "../plugins";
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
} from "./config";
import { orgConfigProblems } from "./config-files";
import { loadFeatureFlags } from "./features";
import { loadSite } from "./site";

const READERS: [string, () => unknown][] = [
  ["settings.yaml", loadSettingsFile],
  ["site.yaml", loadSite],
  ["auth.yaml", loadAuthFile],
  ["plugins.yaml", () => [getNotifier(), getArchiveTarget(), loadFeatureFlags()]],
  ["roles.yaml", loadRolesFile],
  ["ticket-conversion.yaml", loadTicketConversion],
  ["qualification.yaml", loadQualificationCatalog],
  ["inquiry-categories.yaml", loadInquiryCategories],
  ["templates/export.yaml", loadExportTemplate],
  ["import-profiles/default.yaml", loadImportProfile],
  ["project-insight.yaml", loadProjectInsightConfig],
  ["project-review.yaml", loadProjectReviewConfig],
  ["workflows, forms", () => loadAllWorkflows().map((workflow) => workflow.applicationType === "qualification" || loadForm(workflow.form))],
];

export function readAllConfig(): void {
  const { errors, warnings } = orgConfigProblems();
  for (const warning of warnings) console.warn(warning);
  if (errors.length > 0) throw new Error(errors.join("\n"));
  for (const [name, read] of READERS) {
    try {
      read();
    } catch (error) {
      throw new Error(`config/${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

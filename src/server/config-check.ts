// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import {
  loadAllWorkflows,
  loadAuthFile,
  loadExportTemplate,
  loadForm,
  loadImportProfile,
  loadInquiryCategories,
  loadPluginsFile,
  loadProjectInsightConfig,
  loadProjectReviewConfig,
  loadQualificationCatalog,
  loadRolesFile,
  loadSettingsFile,
  loadTicketConversion,
} from "./config";
import { loadFeatureFlags } from "./features";

const READERS: [string, () => unknown][] = [
  ["settings.yaml", loadSettingsFile],
  ["auth.yaml", loadAuthFile],
  ["plugins.yaml", () => [loadPluginsFile(), loadFeatureFlags()]],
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
  for (const [name, read] of READERS) {
    try {
      read();
    } catch (error) {
      throw new Error(`config/${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

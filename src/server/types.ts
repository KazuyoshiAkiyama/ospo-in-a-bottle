// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { BuiltinRole, Capability } from "../shared/capabilities";
import type { WorkflowAction } from "../shared/workflow-actions";

export type { WorkflowAction };

export type { AppType } from "../shared/app-types";
export type AppStatus =
  | "draft"
  | "returned"
  | "manager_review"
  | "ospo_review"
  | "legal_review"
  | "approved"
  | "completed"
  | "rejected";
export type Guard =
  | "always"
  | "managerRequired"
  | "managerSkipped"
  | "legalRequired"
  | "legalSkipped"
  | "qualificationManagerRequired"
  | "qualificationManagerSkipped"
  | "noticeAllowed"
  | "noticeFiled";
export type Relation = "applicant" | "assigned_manager";
export type Requirement = { capability: Capability; relation?: Relation };
export type AuthMode = "dev" | "oidc";

export type Actor = {
  id: string;
  email: string;
  name: string;
  /** The builtin role that lists and exports show for this person. */
  role: BuiltinRole;
  /** Role ids, for display only. Decide with capabilities. */
  roles: string[];
  capabilities: ReadonlySet<Capability>;
  department: string;
  managerId: string | null;
  authMode: AuthMode;
  realUserId: string;
  canSwitchDemo: boolean;
};

export type Policy = {
  managerRequired: boolean;
  legalRequired: boolean;
  closesByReport?: boolean;
  notice?: "allowed" | "filed" | "withheld";
  spotCheck?: boolean;
  grant?: { projectId: string; expiresOn: string };
};

export type FieldWidget = "text" | "textarea" | "number" | "select" | "date" | "checkbox" | "urls" | "license" | "project" | "currency" | "files";

export type FormSnapshot = {
  id: string;
  version: number;
  schema: {
    type: "object";
    additionalProperties?: boolean;
    required?: string[];
    properties: Record<string, { type?: string; enum?: string[]; minimum?: number; maximum?: number; minLength?: number; maxLength?: number; minItems?: number; maxItems?: number; items?: unknown }>;
  };
  ui: {
    order: string[];
    fields: Record<
      string,
      {
        label: string | { ja?: string; en?: string };
        widget: FieldWidget;
        placeholder?: string | { ja?: string; en?: string };
        help?: string | { ja?: string; en?: string };
        options?: { value: string; label: string | { ja?: string; en?: string } }[];
        initial?: string;
        approvedOnly?: boolean;
        /** "only": the files are added after the request is submitted. "also": they can be added at both times. */
        later?: "only" | "also";
        template?: string | { ja?: string; en?: string };
      }
    >;
  };
};

export type EducationSettings = {
  requiredContributionFirst: boolean;
  requiredPublication: boolean;
  requiredRenewal: boolean;
  requiredQualification: boolean;
};

export type PrereviewSettings = {
  projectValidityMonths: number;
  qualificationValidityMonths: number;
  qualificationManagerConsent: boolean;
  fastRouteEnabled: boolean;
  spotCheckRate: number;
};

export type EventSettings = {
  managerApproval: boolean;
  legalDefault: boolean;
  requireLegalForSponsorship: boolean;
};

export type StoredSettings = {
  retentionYears: number;
  fiscalYearStartMonth: number;
  requireManagerApproval: boolean;
  requireLegalForPublication: boolean;
  contributionSimpleRoute: boolean;
  demoMode: boolean;
  education: EducationSettings;
  prereview: PrereviewSettings;
  events: EventSettings;
};

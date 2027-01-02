// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import type { FileRef } from "@/src/shared/form-values";
import type { TicketRoom } from "@/src/shared/ticket-rooms";
import type { AppType } from "@/src/shared/app-types";
import type { NoticeCondition } from "@/src/shared/notice";
import { initialTraining, type DemoCourse, type DemoSignup, type DemoTrainingRecord } from "./training";

export type DemoRole = "developer" | "manager" | "ospo" | "legal" | "admin";

export type DemoUser = {
  id: string;
  email: string;
  name: string;
  role: DemoRole;
  roles: DemoRole[];
  department: string;
};

export type DemoHistoryEntry = {
  at: string;
  actorName: string;
  action: string;
  comment?: string;
};

export type DemoValue = string | number | boolean | string[] | FileRef[];

export type DemoApplication = {
  id: string;
  type: AppType;
  status: "draft" | "returned" | "manager_review" | "ospo_review" | "legal_review" | "approved" | "completed" | "rejected";
  fiscalYear: number;
  title: string;
  applicantId: string;
  applicantName: string;
  managerName: string;
  updatedAt: string;
  policy: { managerRequired: boolean; legalRequired: boolean; closesByReport?: boolean; notice?: "filed"; grant?: { projectId: string; expiresOn: string } };
  conditions?: NoticeCondition[];
  sentBackUrls?: string[];
  data: Record<string, DemoValue>;
  addedFiles?: { field: string; file: FileRef; addedAt: string; addedBy: string }[];
  history: DemoHistoryEntry[];
  eventId?: string;
};

export type DemoProject = {
  id: string;
  name: string;
  repoUrl: string;
  otherUrls?: string[];
  tier: "preapproved" | "conditional" | "individual" | "prohibited";
  effectiveStatus: "approved" | "rereview" | "excluded" | "candidate";
  expiresOn: string | null;
  conditions: string;
  prohibitionReason: string;
  rereviewReason: string;
  license: string;
  scorecard: string;
  lastActivityDays: number;
  vulnerabilities: number;
  warnings: { code: string; message: string }[];
};

export type DemoQualification = {
  id: string;
  userId: string;
  developerName: string;
  effectiveStatus: "qualified" | "pending" | "revoked" | "suspended";
  trainingState: "satisfied" | "missing" | "expired";
  platforms: string[];
  scopes: string[];
  expiresOn: string | null;
};

export type DemoEvent = {
  id: string;
  title: string;
  status: "published" | "recommended" | "closed";
  fiscalYear: number;
  startsOn: string;
  location: string;
  url: string;
  description: string;
  endsOn?: string;
  organizer?: string;
  format?: "online" | "onsite" | "hybrid" | "";
  cfpDeadline?: string;
  cfpUrl?: string;
  cfpLimits?: { title?: number; abstract?: number; bio?: number };
};

export type DemoTicket = {
  id: string;
  title: string;
  category: string;
  status: "new" | "in_progress" | "resolved";
  requesterId: string;
  requesterName: string;
  body: string;
  reply: string;
  updatedAt: string;
  recipients?: { id: string; name: string; message: string; forwardedBy: string; forwardedAt: string }[];
  messages?: { id: string; room: TicketRoom; authorName: string; body: string; createdAt: string }[];
};

export type DemoNote = {
  id: string;
  projectName: string;
  title: string;
  url: string;
  status: "notified" | "recorded" | "converted";
  authorName: string;
  createdAt: string;
};

export type DemoAmount = {
  id: string;
  fiscalYear: number;
  category: "sponsor" | "exhibit" | "membership";
  applicationId?: string;
  title: string;
  counterparty: string;
  amountJpy: number;
  original?: { amount: number; currency: string; rate: number; rateDate: string; rateSource: string };
  occurredOn: string;
  referenceNo: string;
  note: string;
};

export type DemoSettings = {
  fiscalYearStartMonth: number;
  retentionYears: number;
  managerApproval: boolean;
  legalPublication: boolean;
  demoMode: boolean;
  fastRouteEnabled: boolean;
};

export type DemoState = {
  actorId: string;
  settings: DemoSettings;
  users: DemoUser[];
  applications: DemoApplication[];
  projects: DemoProject[];
  qualifications: DemoQualification[];
  courses: DemoCourse[];
  trainingRecords: DemoTrainingRecord[];
  trainingSignups: DemoSignup[];
  events: DemoEvent[];
  tickets: DemoTicket[];
  notes: DemoNote[];
  amounts: DemoAmount[];
  cfpDrafts?: DemoCfpDraft[];
  community?: import("./community").DemoCommunityState;
  speakerBios?: Record<string, string>;
};

export type DemoCfpComment = { id: string; authorId: string; authorName: string; body: string; at: string };

export type DemoCfpDraft = {
  id: string;
  eventId: string;
  userId: string;
  ownerName: string;
  title: string;
  abstract: string;
  audience: string;
  takeaways: string;
  outline: string;
  bio: string;
  talkLength: string;
  talkFormat: string;
  checklist: Record<string, boolean>;
  result: "preparing" | "submitted" | "accepted" | "declined";
  applicationId: string | null;
  sharedWith: string[];
  comments: DemoCfpComment[];
  updatedAt: string;
};

export const SEED_APPLICATION_IDS = ["app-1", "app-2", "app-3", "app-4", "app-5", "app-6"] as const;
export const SEED_PROJECT_IDS = ["proj-1", "proj-2", "proj-3", "proj-4"] as const;
export const SEED_QUALIFICATION_IDS = ["qual-1", "qual-2"] as const;
export const SEED_EVENT_IDS = ["evt-1", "evt-2", "evt-3", "evt-4", "evt-5", "evt-6"] as const;
export const SEED_CFP_IDS = ["cfp-1", "cfp-2"] as const;
export const SEED_TICKET_IDS = ["tkt-1", "tkt-2"] as const;

export const INITIAL_DEMO_USERS: DemoUser[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    email: "tanaka@example.com",
    name: "Misaki Tanaka",
    role: "developer",
    roles: ["developer"],
    department: "Engineering",
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    email: "suzuki@example.com",
    name: "Sho Suzuki",
    role: "manager",
    roles: ["manager"],
    department: "Engineering",
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    email: "sato@example.com",
    name: "Ren Sato",
    role: "ospo",
    roles: ["ospo"],
    department: "OSPO",
  },
  {
    id: "44444444-4444-4444-8444-444444444444",
    email: "takahashi@example.com",
    name: "Aoi Takahashi",
    role: "legal",
    roles: ["legal"],
    department: "Legal",
  },
  {
    id: "55555555-5555-4555-8555-555555555555",
    email: "yamada@example.com",
    name: "Ichiro Yamada",
    role: "admin",
    roles: ["admin"],
    department: "IT",
  },
];

function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

export function createInitialDemoState(): DemoState {
  return {
    actorId: INITIAL_DEMO_USERS[0].id,
    settings: {
      fiscalYearStartMonth: 4,
      retentionYears: 5,
      managerApproval: true,
      legalPublication: true,
      demoMode: true,
      fastRouteEnabled: true,
    },
    users: INITIAL_DEMO_USERS.map((u) => ({ ...u, roles: [...u.roles] })),
    applications: [
      {
        id: "app-1",
        type: "contribution",
        status: "draft",
        fiscalYear: 2026,
        title: "Fix outdated install command in example-cli README",
        applicantId: INITIAL_DEMO_USERS[0].id,
        applicantName: "Misaki Tanaka",
        managerName: "Sho Suzuki",
        updatedAt: "2026-12-18T02:15:00Z",
        policy: { managerRequired: true, legalRequired: false },
        data: {
          projectName: "example-cli",
          repositoryUrl: "https://example.com/example-cli",
          contributionType: "docs",
          description: "Update the outdated installation command in README.md to match the current release.",
          purpose: "Prevent new contributors from hitting setup errors.",
          estimatedHours: 2,
          claDcoConfirmed: true,
          confidentialClear: true,
        },
        history: [{ at: "2026-12-18T02:15:00Z", actorName: "Misaki Tanaka", action: "create" }],
      },
      {
        id: "app-2",
        type: "publication",
        status: "manager_review",
        fiscalYear: 2026,
        title: "Publish tiny-metrics collection library",
        applicantId: INITIAL_DEMO_USERS[0].id,
        applicantName: "Misaki Tanaka",
        managerName: "Sho Suzuki",
        updatedAt: "2026-12-19T04:00:00Z",
        policy: { managerRequired: true, legalRequired: true },
        data: {
          projectName: "tiny-metrics",
          repositoryUrl: "https://example.com/tiny-metrics",
          license: "MIT",
          description: "Publish our shared instrumentation library without internal sample configs.",
          purpose: "Avoid duplicating metrics boilerplate across teams.",
          plannedDate: "2026-12-28",
        },
        history: [
          { at: "2026-12-19T03:50:00Z", actorName: "Misaki Tanaka", action: "create" },
          { at: "2026-12-19T04:00:00Z", actorName: "Misaki Tanaka", action: "submit" },
        ],
      },
      {
        id: "app-blanket",
        type: "blanket_contribution",
        status: "completed",
        fiscalYear: 2026,
        title: "Blanket approval for queue-js",
        applicantId: INITIAL_DEMO_USERS[0].id,
        applicantName: "Misaki Tanaka",
        managerName: "Sho Suzuki",
        updatedAt: "2026-12-10T05:00:00Z",
        policy: { managerRequired: true, legalRequired: false, grant: { projectId: "proj-2", expiresOn: inDays(330) } },
        data: { projectName: "queue-js", projectRole: "contributor", repositoryUrl: ["https://github.com/example/queue-js"], scope: "Documentation and bug fixes", purpose: "Keep the fixes for our batch jobs upstream." },
        history: [
          { at: "2026-12-09T05:00:00Z", actorName: "Misaki Tanaka", action: "submit" },
          { at: "2026-12-09T08:00:00Z", actorName: "Sho Suzuki", action: "approve" },
          { at: "2026-12-10T05:00:00Z", actorName: "Ren Sato", action: "approve" },
        ],
      },
      {
        id: "app-blanket-ended",
        type: "blanket_contribution",
        status: "completed",
        fiscalYear: 2025,
        title: "Blanket approval for example-cli",
        applicantId: INITIAL_DEMO_USERS[0].id,
        applicantName: "Misaki Tanaka",
        managerName: "Sho Suzuki",
        updatedAt: "2025-11-10T05:00:00Z",
        policy: { managerRequired: true, legalRequired: false, grant: { projectId: "proj-1", expiresOn: "2026-11-10" } },
        data: { repositoryUrl: "https://github.com/example/example-cli", scope: "Documentation", purpose: "Correct the setup guide that our teams use." },
        history: [
          { at: "2025-11-08T05:00:00Z", actorName: "Misaki Tanaka", action: "submit" },
          { at: "2025-11-10T05:00:00Z", actorName: "Ren Sato", action: "approve" },
        ],
      },
      {
        id: "app-project",
        type: "project_registration",
        status: "ospo_review",
        fiscalYear: 2026,
        title: "Register the example-labs organization",
        applicantId: INITIAL_DEMO_USERS[0].id,
        applicantName: "Misaki Tanaka",
        managerName: "Sho Suzuki",
        updatedAt: "2026-12-20T05:00:00Z",
        policy: { managerRequired: true, legalRequired: false },
        data: { projectName: "example-labs (fictional)", repositoryUrl: "https://github.com/example-labs", license: "Apache-2.0 OR MIT", purpose: "We use two of its libraries.", scope: "Documentation and bug fixes" },
        history: [
          { at: "2026-12-19T05:00:00Z", actorName: "Misaki Tanaka", action: "submit" },
          { at: "2026-12-20T05:00:00Z", actorName: "Sho Suzuki", action: "approve" },
        ],
      },
      {
        id: "app-membership",
        type: "community_membership",
        status: "completed",
        fiscalYear: 2026,
        title: "Join the Example Foundation",
        applicantId: INITIAL_DEMO_USERS[0].id,
        applicantName: "Misaki Tanaka",
        managerName: "Sho Suzuki",
        updatedAt: "2026-12-19T05:00:00Z",
        policy: { managerRequired: true, legalRequired: true },
        data: { communityName: "Example Foundation (fictional)", communityUrl: "https://example.org/join", purpose: "Vote on the roadmap of queue-js.", fee: 500, feeCurrency: "USD", startsOn: "2027-01-01", endsOn: "2027-12-31", companyAgreement: "yes", takesOffice: false, sharesConfidential: false },
        history: [
          { at: "2026-12-18T05:00:00Z", actorName: "Misaki Tanaka", action: "submit" },
          { at: "2026-12-18T08:00:00Z", actorName: "Sho Suzuki", action: "approve" },
          { at: "2026-12-19T05:00:00Z", actorName: "Ren Sato", action: "approve" },
        ],
      },
      {
        id: "app-3",
        type: "contribution",
        status: "ospo_review",
        fiscalYear: 2026,
        title: "Upstream reconnect retry patch for queue-js",
        applicantId: INITIAL_DEMO_USERS[0].id,
        applicantName: "Misaki Tanaka",
        managerName: "Sho Suzuki",
        updatedAt: "2026-12-19T06:30:00Z",
        policy: { managerRequired: true, legalRequired: false },
        data: {
          projectName: "queue-js",
          repositoryUrl: "https://github.com/example/queue-js",
          contributionType: "bugfix",
          description: "Add short exponential retry on transient socket disconnects.",
          purpose: "Reduce nightly batch job failures.",
          estimatedHours: 6,
          claDcoConfirmed: true,
          confidentialClear: true,
        },
        history: [
          { at: "2026-12-19T01:00:00Z", actorName: "Misaki Tanaka", action: "submit" },
          { at: "2026-12-19T06:30:00Z", actorName: "Sho Suzuki", action: "approve", comment: "Approved for business impact." },
        ],
      },
      {
        id: "app-4",
        type: "publication",
        status: "legal_review",
        fiscalYear: 2026,
        title: "Publish anonymized sample-rides dataset",
        applicantId: INITIAL_DEMO_USERS[0].id,
        applicantName: "Misaki Tanaka",
        managerName: "Sho Suzuki",
        updatedAt: "2026-12-20T01:20:00Z",
        policy: { managerRequired: true, legalRequired: true },
        data: {
          projectName: "sample-rides",
          repositoryUrl: "https://example.com/sample-rides",
          license: "CC-BY-4.0",
          description: "Publish an anonymized mobility sample dataset for reproducible tutorials.",
          purpose: "Provide a minimal public dataset for external benchmarks.",
          plannedDate: "2027-01-15",
        },
        history: [
          { at: "2026-12-18T05:00:00Z", actorName: "Misaki Tanaka", action: "submit" },
          { at: "2026-12-19T02:00:00Z", actorName: "Sho Suzuki", action: "approve" },
          { at: "2026-12-20T01:20:00Z", actorName: "Ren Sato", action: "approve", comment: "Scope looks clean; forwarding to Legal." },
        ],
      },
      {
        id: "app-5",
        type: "publication",
        status: "approved",
        fiscalYear: 2026,
        title: "Publish internal desk-cli utility",
        applicantId: INITIAL_DEMO_USERS[0].id,
        applicantName: "Misaki Tanaka",
        managerName: "Sho Suzuki",
        updatedAt: "2026-12-15T07:10:00Z",
        policy: { managerRequired: true, legalRequired: true },
        data: {
          projectName: "desk-cli",
          repositoryUrl: "https://example.com/desk-cli",
          license: "MIT",
          description: "Extract the generic CLI helpers without company-specific names.",
          purpose: "Share workflow tooling with external contributors.",
          plannedDate: "2026-12-20",
        },
        history: [
          { at: "2026-12-14T03:00:00Z", actorName: "Misaki Tanaka", action: "submit" },
          { at: "2026-12-14T05:00:00Z", actorName: "Sho Suzuki", action: "approve" },
          { at: "2026-12-15T02:00:00Z", actorName: "Ren Sato", action: "approve" },
          { at: "2026-12-15T07:10:00Z", actorName: "Aoi Takahashi", action: "approve", comment: "MIT license is acceptable." },
        ],
      },
      {
        id: "app-6",
        type: "publication",
        status: "returned",
        fiscalYear: 2026,
        title: "Publish ink-guidelines design tokens",
        applicantId: INITIAL_DEMO_USERS[0].id,
        applicantName: "Misaki Tanaka",
        managerName: "Sho Suzuki",
        updatedAt: "2026-12-20T05:45:00Z",
        policy: { managerRequired: true, legalRequired: true },
        data: {
          projectName: "ink-guidelines",
          repositoryUrl: "https://example.com/ink-guidelines",
          license: "Apache-2.0",
          description: "Publish shared color and spacing rules for external partner projects.",
          purpose: "Align visual styling with external collaborators.",
          plannedDate: "2027-01-20",
        },
        history: [
          { at: "2026-12-19T08:00:00Z", actorName: "Misaki Tanaka", action: "submit" },
          {
            at: "2026-12-20T05:45:00Z",
            actorName: "Sho Suzuki",
            action: "send_back",
            comment: "Please clarify the intended external audience in the description.",
          },
        ],
      },
      {
        id: "app-7",
        type: "event_attendance",
        status: "approved",
        fiscalYear: 2026,
        title: "Example Developer Conference 2026 (fictional)",
        applicantId: INITIAL_DEMO_USERS[0].id,
        applicantName: "Misaki Tanaka",
        managerName: "Sho Suzuki",
        updatedAt: "2026-11-01T02:00:00Z",
        policy: { managerRequired: true, legalRequired: false },
        data: { eventName: "Example Developer Conference 2026 (fictional)", purpose: "Learn maintainer practices." },
        history: [{ at: "2026-10-20T02:00:00Z", actorName: "Misaki Tanaka", action: "submit" }],
        eventId: "evt-6",
      },
      {
        id: "app-8",
        type: "event_talk",
        status: "ospo_review",
        fiscalYear: 2026,
        title: "Sample Cloud Native Meetup (fictional)",
        applicantId: INITIAL_DEMO_USERS[0].id,
        applicantName: "Misaki Tanaka",
        managerName: "Sho Suzuki",
        updatedAt: "2026-12-19T02:00:00Z",
        policy: { managerRequired: true, legalRequired: false },
        data: { eventName: "Sample Cloud Native Meetup (fictional)", talkTitle: "Tracing a small service", abstract: "A short tour of tracing basics.", materialsReview: [{ id: "file-1", name: "tracing-draft.pdf", size: 240000 }] },
        history: [{ at: "2026-12-19T02:00:00Z", actorName: "Misaki Tanaka", action: "submit" }],
        eventId: "evt-3",
      },
      {
        id: "app-9",
        type: "event_attendance",
        status: "manager_review",
        fiscalYear: 2026,
        title: "Fictional Docs Community Day (fictional)",
        applicantId: INITIAL_DEMO_USERS[1].id,
        applicantName: "Sho Suzuki",
        managerName: "Sho Suzuki",
        updatedAt: "2026-12-21T02:00:00Z",
        policy: { managerRequired: true, legalRequired: false },
        data: { eventName: "Fictional Docs Community Day (fictional)", purpose: "Meet documentation maintainers." },
        history: [{ at: "2026-12-21T02:00:00Z", actorName: "Sho Suzuki", action: "submit" }],
        eventId: "evt-4",
      },
    ],
    projects: [
      {
        id: "proj-1",
        name: "example-cli",
        repoUrl: "https://github.com/example/example-cli",
        tier: "preapproved",
        effectiveStatus: "approved",
        expiresOn: "2027-03-31",
        conditions: "Docs and bugfixes only via fast-route notice.",
        prohibitionReason: "",
        rereviewReason: "",
        license: "Apache-2.0",
        scorecard: "8.2 / 10",
        lastActivityDays: 4,
        vulnerabilities: 0,
        warnings: [],
      },
      {
        id: "proj-2",
        name: "queue-js",
        repoUrl: "https://github.com/example/queue-js",
        tier: "conditional",
        effectiveStatus: "approved",
        expiresOn: "2027-03-31",
        conditions: "Requires DCO sign-off on all commits.",
        prohibitionReason: "",
        rereviewReason: "",
        license: "MIT",
        scorecard: "7.4 / 10",
        lastActivityDays: 11,
        vulnerabilities: 0,
        warnings: [],
      },
      {
        id: "proj-3",
        name: "legacy-crypto",
        repoUrl: "https://github.com/example/legacy-crypto",
        tier: "prohibited",
        effectiveStatus: "excluded",
        expiresOn: null,
        conditions: "",
        prohibitionReason: "Unmaintained cryptographic implementation with known CVEs.",
        rereviewReason: "",
        license: "GPL-3.0",
        scorecard: "2.9 / 10",
        lastActivityDays: 640,
        vulnerabilities: 4,
        warnings: [{ code: "vuln", message: "4 known vulnerabilities" }],
      },
      {
        id: "proj-4",
        name: "sample-rides",
        repoUrl: "https://github.com/example/sample-rides",
        tier: "individual",
        effectiveStatus: "rereview",
        expiresOn: "2026-12-31",
        conditions: "Individual review required per contribution.",
        prohibitionReason: "",
        rereviewReason: "Scorecard dropped below threshold.",
        license: "MIT",
        scorecard: "4.6 / 10",
        lastActivityDays: 95,
        vulnerabilities: 1,
        warnings: [{ code: "scorecard", message: "Scorecard below 5.0" }],
      },
    ],
    qualifications: [
      {
        id: "qual-1",
        userId: INITIAL_DEMO_USERS[0].id,
        developerName: "Misaki Tanaka",
        effectiveStatus: "qualified",
        trainingState: "satisfied",
        platforms: ["GitHub"],
        scopes: ["docs", "bugfix"],
        expiresOn: "2027-03-31",
      },
      {
        id: "qual-2",
        userId: INITIAL_DEMO_USERS[1].id,
        developerName: "Sho Suzuki",
        effectiveStatus: "pending",
        trainingState: "satisfied",
        platforms: ["GitHub", "GitLab"],
        scopes: ["docs"],
        expiresOn: null,
      },
    ],
    ...initialTraining(INITIAL_DEMO_USERS.map((user) => user.id)),
    events: [
      {
        id: "evt-1",
        title: "Sample Open Source Summit 2026 (fictional)",
        status: "published",
        fiscalYear: 2026,
        startsOn: "2027-02-04",
        endsOn: "2027-02-05",
        location: "Osaka, Japan",
        organizer: "Example Open Source Group",
        url: "https://example.com/sample-oss-summit",
        description: "Fictional summit with maintainer tracks and OSPO roundtable sessions.",
        format: "hybrid",
        cfpDeadline: "2027-01-03",
        cfpUrl: "https://example.com/sample-oss-summit/cfp",
        cfpLimits: { title: 70, abstract: 1200, bio: 400 },
      },
      {
        id: "evt-2",
        title: "Placeholder Frontend Fest (fictional)",
        status: "recommended",
        fiscalYear: 2026,
        startsOn: "2027-03-14",
        location: "Fukuoka, Japan",
        organizer: "Placeholder Frontend Club",
        url: "https://example.com/placeholder-frontend-fest",
        description: "Fictional community-organized talks on frontend tooling.",
        format: "onsite",
      },
      {
        id: "evt-3",
        title: "Sample Cloud Native Meetup (fictional)",
        status: "published",
        fiscalYear: 2026,
        startsOn: "2026-12-31",
        location: "Online",
        organizer: "Sample Community",
        url: "https://example.com/sample-cn-meetup",
        description: "Fictional online meetup on observability and cloud-native tooling.",
        format: "online",
        cfpDeadline: "2026-12-25",
        cfpUrl: "https://example.com/sample-cn-meetup/cfp",
      },
      {
        id: "evt-4",
        title: "Fictional Docs Community Day (fictional)",
        status: "published",
        fiscalYear: 2026,
        startsOn: "2027-03-20",
        location: "Kyoto, Japan",
        organizer: "Fictional Docs Guild",
        url: "https://example.com/fictional-docs-day",
        description: "Fictional day of documentation talks and writing sprints.",
        format: "onsite",
        cfpDeadline: "2027-01-21",
        cfpUrl: "https://example.com/fictional-docs-day/cfp",
      },
      {
        id: "evt-5",
        title: "Demo Security Conference (fictional)",
        status: "published",
        fiscalYear: 2026,
        startsOn: "2027-04-16",
        endsOn: "2027-04-17",
        location: "Tokyo, Japan",
        organizer: "Demo Security Forum",
        url: "https://example.com/demo-security-conf",
        description: "Fictional conference on supply chain security.",
        format: "onsite",
      },
      {
        id: "evt-6",
        title: "Example Developer Conference 2026 (fictional)",
        status: "published",
        fiscalYear: 2026,
        startsOn: "2026-11-12",
        endsOn: "2026-11-13",
        location: "Tokyo, Japan",
        organizer: "Example Foundation",
        url: "https://example.com/example-devconf",
        description: "Fictional developer conference held in November.",
        format: "hybrid",
        cfpDeadline: "2026-09-30",
      },
    ],
    cfpDrafts: [
      {
        id: "cfp-1",
        eventId: "evt-1",
        userId: INITIAL_DEMO_USERS[0].id,
        ownerName: "Misaki Tanaka",
        title: "Shipping license checks in CI without slowing developers",
        abstract: "How our team added automated license checks to CI and kept feedback fast enough that developers did not bypass it.",
        audience: "Engineers who maintain CI pipelines",
        takeaways: "A small policy file format\nHow to cache scan results",
        outline: "1. The problem\n2. The check\n3. Results\n4. Lessons",
        bio: "Misaki Tanaka is a software engineer who maintains internal build tooling and contributes to open source CLIs.",
        talkLength: "30 min",
        talkFormat: "Session",
        checklist: { confidentiality: true, employer: false, license: true, bio: true, reviewed: false },
        result: "preparing",
        applicationId: null,
        sharedWith: [INITIAL_DEMO_USERS[1].id],
        comments: [
          { id: "cfpc-1", authorId: INITIAL_DEMO_USERS[1].id, authorName: "Sho Suzuki", body: "Add one concrete number from the pilot, and the abstract will be stronger.", at: "2026-12-20T05:00:00Z" },
        ],
        updatedAt: "2026-12-20T05:10:00Z",
      },
    ],
    speakerBios: {},
    tickets: [
      {
        id: "tkt-1",
        title: "GPL-3.0 dependency check for internal build script",
        category: "license",
        status: "new",
        requesterId: INITIAL_DEMO_USERS[0].id,
        requesterName: "Misaki Tanaka",
        body: "Can we invoke a GPL-3.0 CLI tool during CI without affecting our Apache-2.0 distribution?",
        reply: "",
        updatedAt: "2026-12-20T03:00:00Z",
        recipients: [{ id: INITIAL_DEMO_USERS[1].id, name: "Sho Suzuki", message: "Does your build script ship the tool?", forwardedBy: "Ren Sato", forwardedAt: "2026-12-20T04:00:00Z" }],
        messages: [
          { id: "msg-1", room: "recipients", authorName: "Sho Suzuki", body: "No. Only the CI job calls it.", createdAt: "2026-12-20T05:00:00Z" },
          { id: "msg-2", room: "with_legal", authorName: "Aoi Takahashi", body: "Calling it as a separate process is fine.", createdAt: "2026-12-20T06:00:00Z" },
          { id: "msg-3", room: "ospo_only", authorName: "Ren Sato", body: "Add this case to the license guide.", createdAt: "2026-12-20T06:30:00Z" },
        ],
      },
      {
        id: "tkt-2",
        title: "Review slide deck for OSS Summit lightning talk",
        category: "event",
        status: "in_progress",
        requesterId: INITIAL_DEMO_USERS[0].id,
        requesterName: "Misaki Tanaka",
        body: "Attached draft outline covering our internal metrics migration.",
        reply: "Reviewing trademark usage on slide 4.",
        updatedAt: "2026-12-20T07:15:00Z",
      },
    ],
    notes: [
      {
        id: "note-1",
        projectName: "example-cli",
        title: "Fix typo in installation guide",
        url: "https://github.com/example/example-cli/pull/142",
        status: "notified",
        authorName: "Misaki Tanaka",
        createdAt: "2026-12-16T05:30:00Z",
      },
    ],
    amounts: [
      {
        id: "amt-1",
        fiscalYear: 2026,
        category: "sponsor",
        title: "Developer Meetup Sponsorship",
        counterparty: "Developer Meetup",
        amountJpy: 50000,
        occurredOn: "2026-05-20",
        referenceNo: "HAND-2026-1",
        note: "Transferred from accounting ledger",
      },
      {
        id: "amt-2",
        fiscalYear: 2025,
        category: "exhibit",
        title: "Tech Book Fest Booth",
        counterparty: "Tech Book Fest",
        amountJpy: 120000,
        occurredOn: "2025-11-02",
        referenceNo: "HAND-2025-4",
        note: "",
      },
    ],
  };
}

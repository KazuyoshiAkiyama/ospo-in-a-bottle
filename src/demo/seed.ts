// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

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

export type DemoApplication = {
  id: string;
  type: "contribution" | "publication" | "event_attendance" | "event_talk" | "sponsorship";
  status: "draft" | "returned" | "manager_review" | "ospo_review" | "legal_review" | "approved" | "completed" | "rejected";
  fiscalYear: number;
  title: string;
  applicantId: string;
  applicantName: string;
  managerName: string;
  updatedAt: string;
  policy: { managerRequired: boolean; legalRequired: boolean; closesByReport?: boolean };
  data: Record<string, string | number | boolean>;
  history: DemoHistoryEntry[];
};

export type DemoProject = {
  id: string;
  name: string;
  repoUrl: string;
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
  effectiveStatus: "qualified" | "pending" | "revoked";
  trainingState: "satisfied" | "missing" | "expired";
  platforms: string[];
  scopes: string[];
  expiresOn: string | null;
};

export type DemoTrainingRecord = {
  userId: string;
  name: string;
  department: string;
  state: "satisfied" | "missing" | "expired";
  completedOn: string | null;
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
};

export type DemoNote = {
  id: string;
  projectName: string;
  title: string;
  url: string;
  status: "recorded" | "flagged";
  authorName: string;
  createdAt: string;
};

export type DemoAmount = {
  id: string;
  fiscalYear: number;
  category: "sponsor" | "exhibit";
  title: string;
  counterparty: string;
  amountJpy: number;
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
  courseId: string;
  guideUrl: string;
};

export type DemoState = {
  actorId: string;
  settings: DemoSettings;
  users: DemoUser[];
  applications: DemoApplication[];
  projects: DemoProject[];
  qualifications: DemoQualification[];
  trainings: DemoTrainingRecord[];
  events: DemoEvent[];
  tickets: DemoTicket[];
  notes: DemoNote[];
  amounts: DemoAmount[];
  community?: import("./community").DemoCommunityState;
};

export const SEED_APPLICATION_IDS = ["app-1", "app-2", "app-3", "app-4", "app-5", "app-6"] as const;
export const SEED_PROJECT_IDS = ["proj-1", "proj-2", "proj-3", "proj-4"] as const;
export const SEED_QUALIFICATION_IDS = ["qual-1", "qual-2"] as const;
export const SEED_EVENT_IDS = ["evt-1", "evt-2"] as const;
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
      courseId: "OSS-101",
      guideUrl: "https://example.com/oss-training",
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
          repositoryUrl: "https://example.com/queue-js",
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
    trainings: [
      { userId: INITIAL_DEMO_USERS[0].id, name: "Misaki Tanaka", department: "Engineering", state: "satisfied", completedOn: "2026-04-12", expiresOn: "2027-03-31" },
      { userId: INITIAL_DEMO_USERS[1].id, name: "Sho Suzuki", department: "Engineering", state: "satisfied", completedOn: "2026-04-18", expiresOn: "2027-03-31" },
      { userId: INITIAL_DEMO_USERS[2].id, name: "Ren Sato", department: "OSPO", state: "satisfied", completedOn: "2026-04-05", expiresOn: "2027-03-31" },
      { userId: INITIAL_DEMO_USERS[3].id, name: "Aoi Takahashi", department: "Legal", state: "satisfied", completedOn: "2026-04-09", expiresOn: "2027-03-31" },
      { userId: INITIAL_DEMO_USERS[4].id, name: "Ichiro Yamada", department: "IT", state: "missing", completedOn: null, expiresOn: null },
    ],
    events: [
      {
        id: "evt-1",
        title: "OSS Summit Tokyo 2026",
        status: "published",
        fiscalYear: 2026,
        startsOn: "2026-12-28",
        location: "Tokyo, Japan",
        url: "https://example.com/oss-summit-tokyo",
        description: "Annual open source summit with maintainer tracks and OSPO roundtable sessions.",
      },
      {
        id: "evt-2",
        title: "Cloud Native Community Day",
        status: "recommended",
        fiscalYear: 2026,
        startsOn: "2027-02-14",
        location: "Osaka, Japan",
        url: "https://example.com/cncd-osaka",
        description: "Community-organized engineering talks on observability and cloud-native tooling.",
      },
    ],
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
        status: "recorded",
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

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export const COURSE_KINDS = ["link", "content", "in_person"] as const;
export type CourseKind = (typeof COURSE_KINDS)[number];
export const COURSE_STATUSES = ["draft", "published", "archived"] as const;
export type CourseStatus = (typeof COURSE_STATUSES)[number];

export type RecordSource = "self" | "staff" | "csv" | "attendance";

export type TrainingFile = { id: string; name: string; mediaType: string; size: number; missing: boolean };

export type CourseSession = {
  id: string;
  startsAt: string;
  endsAt: string;
  place: string;
  capacity: number;
  taken: number;
  cancelled: boolean;
  signedUp: boolean;
};

export type CourseState = "missing" | "satisfied" | "expired";

export type CourseView = {
  id: string;
  code: string;
  kind: CourseKind;
  required: boolean;
  validityMonths: number;
  status: CourseStatus;
  version: number;
  title: string;
  summary: string;
  url: string;
  body: string;
  files: TrainingFile[];
  sessions: CourseSession[];
  state: CourseState;
  expiresOn: string | null;
};

export type CourseInput = {
  code: string;
  kind: CourseKind;
  required: boolean;
  validityMonths: number;
  status: CourseStatus;
  title: string;
  summary: string;
  url: string;
  body: string;
  files: string[];
};

export const FILE_TYPES: Record<string, string> = {
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
  mp4: "video/mp4",
  webm: "video/webm",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

export const CHUNK_BYTES = 8 * 1024 * 1024;

export function selfReportOpen(course: Pick<CourseView, "kind" | "sessions">, now = new Date().toISOString()): boolean {
  return course.kind !== "in_person" || course.sessions.some((session) => session.signedUp && !session.cancelled && session.startsAt <= now);
}

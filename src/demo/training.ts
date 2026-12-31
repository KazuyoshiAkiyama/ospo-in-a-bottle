// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { CourseAction, CourseAttendee } from "@/components/course-views";
import type { CourseInput, CourseSession, CourseState, CourseView, RecordSource } from "@/src/shared/training";
import type { DemoState, DemoUser } from "./seed";

export type DemoCourse = Omit<CourseView, "state" | "expiresOn" | "sessions"> & { sessions: Omit<CourseSession, "taken" | "signedUp">[] };
export type DemoTrainingRecord = { id: string; userId: string; courseId: string; completedOn: string; expiresOn: string; source: RecordSource; revoked: boolean };
export type DemoSignup = { sessionId: string; userId: string; attended: boolean };
type TrainingPart = Pick<DemoState, "courses" | "trainingRecords" | "trainingSignups">;

const today = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

function standing(state: TrainingPart, userId: string, code: string): { state: CourseState; expiresOn: string | null } {
  const expiresOn = state.trainingRecords.filter((item) => item.userId === userId && item.courseId === code && !item.revoked).map((item) => item.expiresOn).sort().at(-1) ?? null;
  return { state: !expiresOn ? "missing" : expiresOn < today() ? "expired" : "satisfied", expiresOn };
}

export function demoCourses(state: TrainingPart, userId: string): CourseView[] {
  return state.courses.map((course) => ({
    ...course,
    ...standing(state, userId, course.code),
    sessions: course.sessions.map((session) => {
      const signups = state.trainingSignups.filter((item) => item.sessionId === session.id);
      return { ...session, taken: signups.length, signedUp: signups.some((item) => item.userId === userId) };
    }),
  }));
}

export function demoTrained(state: TrainingPart, userId: string): boolean {
  return demoCourses(state, userId).every((course) => !course.required || course.status !== "published" || course.state === "satisfied");
}

export function demoMustRetrain(state: TrainingPart, userId: string): boolean {
  return demoCourses(state, userId).some(
    (course) => course.required && course.status === "published" && course.state !== "satisfied" && state.trainingRecords.some((item) => item.userId === userId && item.courseId === course.code && item.revoked),
  );
}

export function demoRevoke<T extends TrainingPart & Pick<DemoState, "qualifications">>(state: T, userId: string, course: DemoCourse): T {
  const before = standing(state, userId, course.code);
  const latest = state.trainingRecords.find((item) => item.userId === userId && item.courseId === course.code && !item.revoked && item.expiresOn === before.expiresOn);
  const next = { ...state, trainingRecords: state.trainingRecords.map((item) => (item === latest ? { ...item, revoked: true } : item)) };
  if (!course.required || course.status !== "published" || before.state !== "satisfied" || standing(next, userId, course.code).state === "satisfied") return next;
  return {
    ...next,
    qualifications: state.qualifications.map((item) => (item.userId === userId && item.effectiveStatus === "qualified" ? { ...item, effectiveStatus: "suspended" as const, trainingState: "missing" as const } : item)),
  };
}

export function demoAttendees(state: TrainingPart & { users: DemoUser[] }, course: DemoCourse): CourseAttendee[] {
  return state.trainingSignups
    .filter((item) => course.sessions.some((session) => session.id === item.sessionId))
    .map((item) => {
      const user = state.users.find((person) => person.id === item.userId);
      const reported = state.trainingRecords.some((record) => record.userId === item.userId && record.courseId === course.code && !record.revoked);
      return { ...item, name: user?.name ?? item.userId, department: user?.department ?? "", reported };
    });
}

export function addRecord<T extends TrainingPart>(state: T, course: DemoCourse, userId: string, source: DemoTrainingRecord["source"]): T {
  const completedOn = today();
  const end = new Date(`${completedOn}T00:00:00Z`);
  end.setUTCMonth(end.getUTCMonth() + course.validityMonths);
  const record: DemoTrainingRecord = { id: `rec-${userId}-${Date.now()}`, userId, courseId: course.code, completedOn, expiresOn: end.toISOString().slice(0, 10), source, revoked: false };
  const same = (item: DemoTrainingRecord) => item.userId === userId && item.courseId === course.code && item.completedOn === completedOn && !item.revoked;
  return { ...state, trainingRecords: [record, ...state.trainingRecords.filter((item) => !same(item))] };
}

export function applyCourseAction<T extends TrainingPart>(state: T, userId: string, courseId: string, action: CourseAction): T {
  const course = state.courses.find((item) => item.id === courseId);
  if (!course) return state;
  const replace = (sessions: DemoCourse["sessions"]) => ({ ...state, courses: state.courses.map((item) => (item.id === courseId ? { ...item, sessions } : item)) });
  switch (action.action) {
    case "complete":
      return addRecord(state, course, userId, "self");
    case "sign_up":
      return { ...state, trainingSignups: [...state.trainingSignups, { sessionId: action.sessionId, userId, attended: false }] };
    case "leave":
      return { ...state, trainingSignups: state.trainingSignups.filter((item) => item.sessionId !== action.sessionId || item.userId !== userId) };
    case "attend":
      return addRecord(
        { ...state, trainingSignups: state.trainingSignups.map((item) => (item.sessionId === action.sessionId && item.userId === action.userId ? { ...item, attended: true } : item)) },
        course,
        action.userId,
        "attendance",
      );
    case "cancel_session":
      return replace(course.sessions.map((session) => (session.id === action.sessionId ? { ...session, cancelled: true } : session)));
    case "add_session": {
      const utc = (value: string) => new Date(`${value}:00+09:00`).toISOString();
      return replace([...course.sessions, { id: `session-${Date.now()}`, startsAt: utc(action.startsAt), endsAt: utc(action.endsAt), place: action.place, capacity: action.capacity, cancelled: false }]);
    }
  }
}

export function saveDemoCourse<T extends TrainingPart>(state: T, id: string, input: CourseInput, names: ReadonlyMap<string, string>): T {
  const before = state.courses.find((item) => item.id === id);
  const course: DemoCourse = {
    ...input,
    id,
    version: (before?.version ?? 0) + 1,
    sessions: before?.sessions ?? [],
    files: input.files.map((file) => before?.files.find((item) => item.id === file) ?? { id: file, name: names.get(file) ?? file, mediaType: "", size: 0, missing: false }),
  };
  return { ...state, courses: before ? state.courses.map((item) => (item.id === id ? course : item)) : [...state.courses, course] };
}

export function initialTraining(userIds: string[]): TrainingPart {
  const base = { status: "published" as const, version: 1, validityMonths: 12, url: "", body: "", files: [], sessions: [] };
  return {
    courses: [
      { ...base, id: "course-basics", code: "OSS-101", kind: "link", required: true, title: "Open source basics", summary: "An external course on licenses and notices. About 40 minutes.", url: "https://example.com/oss-training" },
      {
        ...base,
        id: "course-publish",
        code: "OSS-201",
        kind: "content",
        required: false,
        title: "Before you publish a repository",
        summary: "What to check before the publication request.",
        body: "## What you will learn\n\n1. Check who owns the code.\n2. Choose a license.\n3. Remove secrets and internal addresses.\n\nRead the slides, watch the video, and then report completion.",
        files: [
          { id: "file-slides", name: "publish-checklist.pptx", mediaType: "", size: 0, missing: false },
          { id: "file-video", name: "license-choice.mp4", mediaType: "video/mp4", size: 0, missing: false },
        ],
      },
      {
        ...base,
        id: "course-workshop",
        code: "OSS-301",
        kind: "in_person",
        required: false,
        title: "License review workshop",
        summary: "A half-day workshop with the legal team.",
        sessions: [
          { id: "session-past", startsAt: "2026-06-10T04:00:00.000Z", endsAt: "2026-06-10T07:00:00.000Z", place: "Tokyo office, room 5A", capacity: 12, cancelled: false },
          { id: "session-next", startsAt: "2027-06-09T04:00:00.000Z", endsAt: "2027-06-09T07:00:00.000Z", place: "Osaka office, room 2", capacity: 12, cancelled: false },
        ],
      },
    ],
    trainingRecords: userIds.slice(0, 4).map((userId, index) => ({ id: `rec-${index}`, userId, courseId: "OSS-101", completedOn: `2026-04-${12 + index}`, expiresOn: "2027-04-11", source: index === 0 ? "self" : "staff", revoked: false })),
    trainingSignups: [{ sessionId: "session-past", userId: userIds[0], attended: false }],
  };
}

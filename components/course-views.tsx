"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ExternalLink } from "@/components/external-link";
import { Icon } from "@/components/icons";
import { useLocale } from "@/components/locale";
import { formatDateTime } from "@/src/shared/format";
import { translateError } from "@/src/shared/messages";
import { selfReportOpen, type CourseSession, type CourseView } from "@/src/shared/training";
import { trainingMessages } from "@/src/shared/training-messages";

export type CourseAction =
  | { action: "complete" }
  | { action: "add_session"; startsAt: string; endsAt: string; place: string; capacity: number }
  | { action: "cancel_session" | "sign_up" | "leave"; sessionId: string }
  | { action: "attend"; sessionId: string; userId: string };

export type RunCourseAction = (courseId: string, action: CourseAction) => Promise<string | null>;

export type CourseAttendee = { sessionId: string; userId: string; name: string; department: string; attended: boolean; reported: boolean };

const runCourseAction: RunCourseAction = async (courseId, action) => {
  const response = await fetch(`/api/training/courses/${courseId}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(action) }).catch(() => null);
  if (response?.ok) return null;
  return ((await response?.json().catch(() => null)) as { error?: string } | null)?.error ?? "";
};

function useRun(run: RunCourseAction) {
  const router = useRouter();
  const locale = useLocale();
  const m = trainingMessages(locale);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function act(courseId: string, action: CourseAction, done = "") {
    setPending(true);
    setMessage("");
    const error = await run(courseId, action);
    setPending(false);
    setMessage(error === null ? done : error ? translateError(error, locale) : m.failed);
    if (error === null) router.refresh();
    return error === null;
  }
  return { m, locale, pending, message, act };
}

function CourseStatus({ course }: { course: CourseView }) {
  const m = trainingMessages(useLocale());
  return (
    <p className="course-status">
      <span className={`status-badge ${course.state}`}>
        <Icon name={course.state === "satisfied" ? "check" : "warning"} />
        {m.state[course.state]}
      </span>
      {course.expiresOn ? <span className="muted">{m.until(course.expiresOn)}</span> : null}
      {course.required ? <span className="chip">{m.required}</span> : null}
      <span className="chip">{m.kind[course.kind]}</span>
      {course.status !== "published" ? <span className="chip">{m.status[course.status]}</span> : null}
    </p>
  );
}

function CompleteButton({ course, pending, onClick }: { course: CourseView; pending: boolean; onClick: () => void }) {
  const m = trainingMessages(useLocale());
  if (course.status !== "published" || !selfReportOpen(course)) return null;
  return (
    <button type="button" className="btn" disabled={pending} onClick={onClick}>
      {course.state === "satisfied" ? m.again : m.complete}
    </button>
  );
}

export function CourseList({ courses, canReport, run = runCourseAction, hrefFor = (id) => `/training/${id}` }: { courses: CourseView[]; canReport: boolean; run?: RunCourseAction; hrefFor?: (id: string) => string }) {
  const m = trainingMessages(useLocale());
  if (courses.length === 0) return <p className="muted">{m.empty}</p>;
  return (
    <div className="stack">
      {courses.map((course) => (
        <CourseCard key={course.id} course={course} canReport={canReport} run={run} href={hrefFor(course.id)} />
      ))}
    </div>
  );
}

function CourseCard({ course, canReport, run, href }: { course: CourseView; canReport: boolean; run: RunCourseAction; href: string }) {
  const { m, pending, message, act } = useRun(run);
  return (
    <section className="card">
      <h2>
        <Link href={href}>{course.title}</Link>
      </h2>
      <CourseStatus course={course} />
      {course.summary ? <p>{course.summary}</p> : null}
      <div className="form-actions">
        {course.kind === "link" ? (
          <a className="btn primary" href={course.url} target="_blank" rel="noopener noreferrer">
            {m.take}
          </a>
        ) : (
          <Link className="btn primary" href={href}>
            {course.kind === "in_person" ? m.chooseDate : m.take}
          </Link>
        )}
        {canReport ? <CompleteButton course={course} pending={pending} onClick={() => void act(course.id, { action: "complete" }, m.recorded)} /> : null}
      </div>
      <p role="status">{message}</p>
    </section>
  );
}

export function CourseDetail({
  course,
  bodyHtml,
  canReport,
  attendees,
  run = runCourseAction,
  fileHref = (id) => `/api/training/files/${id}`,
}: {
  course: CourseView;
  bodyHtml: string;
  canReport: boolean;
  attendees: CourseAttendee[] | null;
  run?: RunCourseAction;
  fileHref?: (id: string) => string | null;
}) {
  const { m, locale, pending, message, act } = useRun(run);
  const now = new Date().toISOString();
  return (
    <>
      <CourseStatus course={course} />
      {course.summary ? <p className="lede">{course.summary}</p> : null}
      {course.url ? (
        <p>
          <ExternalLink href={course.url}>{m.openLink}</ExternalLink>
        </p>
      ) : null}
      {bodyHtml ? <div className="article-body" dangerouslySetInnerHTML={{ __html: bodyHtml }} /> : null}
      {course.files.length > 0 ? (
        <section className="card stack">
          <h2>{m.materials}</h2>
          {course.files.map((file) => {
            const href = fileHref(file.id);
            return (
              <div key={file.id} className="course-file">
                <strong>{file.name}</strong>
                {file.missing ? <p className="muted">{m.missingFile}</p> : null}
                {!file.missing && !href ? <p className="muted">{m.demoFile}</p> : null}
                {!file.missing && href && file.mediaType.startsWith("video/") ? <video controls preload="metadata" src={href} aria-label={file.name} /> : null}
                {!file.missing && href && !file.mediaType.startsWith("video/") ? (
                  <a className="btn" href={href} target="_blank" rel="noopener noreferrer">
                    {/^(image\/|application\/pdf$)/.test(file.mediaType) ? m.open : m.download}
                  </a>
                ) : null}
              </div>
            );
          })}
        </section>
      ) : null}
      {course.kind === "in_person" ? (
        <section className="card stack">
          <h2>{m.sessions}</h2>
          <p className="muted">{m.inPersonHelp}</p>
          {course.sessions.length === 0 ? <p className="muted">{m.noSessions}</p> : null}
          {course.sessions.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              open={session.startsAt > now && course.status === "published"}
              canSignUp={canReport}
              attendees={attendees?.filter((item) => item.sessionId === session.id) ?? null}
              started={session.startsAt <= now}
              pending={pending}
              onAct={(action) => void act(course.id, action)}
            />
          ))}
          {attendees ? <SessionForm pending={pending} onAdd={(input) => act(course.id, { action: "add_session", ...input })} /> : null}
        </section>
      ) : null}
      {canReport ? (
        <div className="form-actions">
          <CompleteButton course={course} pending={pending} onClick={() => void act(course.id, { action: "complete" }, m.recorded)} />
        </div>
      ) : null}
      <p role="status" lang={locale}>{message}</p>
    </>
  );
}

function SessionRow({
  session,
  open,
  started,
  canSignUp,
  attendees,
  pending,
  onAct,
}: {
  session: CourseSession;
  open: boolean;
  started: boolean;
  canSignUp: boolean;
  attendees: CourseAttendee[] | null;
  pending: boolean;
  onAct: (action: CourseAction) => void;
}) {
  const locale = useLocale();
  const m = trainingMessages(locale);
  const [cancelling, setCancelling] = useState(false);
  const full = session.taken >= session.capacity;
  return (
    <div className="course-session">
      <strong>
        {formatDateTime(session.startsAt)} – {formatDateTime(session.endsAt)}
      </strong>
      <p>
        {session.place} · {m.seats(session.taken, session.capacity)}
        {session.cancelled ? ` · ${m.cancelled}` : session.signedUp ? ` · ${m.signedUp}` : ""}
      </p>
      <div className="form-actions">
        {canSignUp && open && !session.cancelled ? (
          <button type="button" className={session.signedUp ? "btn" : "btn primary"} disabled={pending || (full && !session.signedUp)} onClick={() => onAct({ action: session.signedUp ? "leave" : "sign_up", sessionId: session.id })}>
            {session.signedUp ? m.leave : full ? m.full : m.signUp}
          </button>
        ) : null}
        {attendees && open && !session.cancelled ? (
          <button type="button" className={cancelling ? "btn danger" : "btn"} disabled={pending} onClick={() => (cancelling ? onAct({ action: "cancel_session", sessionId: session.id }) : setCancelling(true))}>
            {cancelling ? m.cancelSessionSure : m.cancelSession}
          </button>
        ) : null}
      </div>
      {attendees ? (
        <details>
          <summary>
            {m.attendance} ({attendees.length})
          </summary>
          <p className="muted">{m.attendanceWhy}</p>
          {attendees.length === 0 ? <p className="muted">{m.noSignups}</p> : null}
          <ul className="attendees">
            {attendees.map((person) => (
              <li key={person.userId}>
                <span>
                  {person.name} <span className="muted">{person.department}</span>
                  {person.reported && !person.attended ? <span className="muted"> · {m.selfReported}</span> : null}
                </span>
                {person.attended ? (
                  <span className="status-badge satisfied">
                    <Icon name="check" />
                    {m.attended}
                  </span>
                ) : started && !session.cancelled ? (
                  <button type="button" className="btn" aria-label={`${m.confirmAttendance}: ${person.name}`} disabled={pending} onClick={() => onAct({ action: "attend", sessionId: session.id, userId: person.userId })}>
                    {m.confirmAttendance}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function SessionForm({ pending, onAdd }: { pending: boolean; onAdd: (input: { startsAt: string; endsAt: string; place: string; capacity: number }) => Promise<boolean> }) {
  const m = trainingMessages(useLocale());
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (key: string) => String(data.get(key) ?? "");
    if (await onAdd({ startsAt: text("startsAt"), endsAt: text("endsAt"), place: text("place"), capacity: Number(text("capacity")) })) form.reset();
  }
  return (
    <form className="stack" onSubmit={(event) => void submit(event)}>
      <h3>{m.addSession}</h3>
      <div className="field">
        <label htmlFor="session-start">{m.startsAt}</label>
        <input id="session-start" name="startsAt" type="datetime-local" required />
      </div>
      <div className="field">
        <label htmlFor="session-end">{m.endsAt}</label>
        <input id="session-end" name="endsAt" type="datetime-local" required />
      </div>
      <div className="field">
        <label htmlFor="session-place">{m.place}</label>
        <input id="session-place" name="place" maxLength={200} required />
      </div>
      <div className="field">
        <label htmlFor="session-capacity">{m.capacity}</label>
        <input id="session-capacity" name="capacity" type="number" min={1} max={10000} defaultValue={20} required />
      </div>
      <button className="btn" type="submit" disabled={pending}>
        {m.addSession}
      </button>
    </form>
  );
}

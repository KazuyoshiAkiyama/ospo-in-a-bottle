"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CourseDetail, CourseList, type RunCourseAction } from "@/components/course-views";
import { CourseForm, type CourseTransport } from "@/components/course-form";
import { TrainingHistory } from "@/components/training-history";
import { renderMarkdownLite } from "@/src/shared/markdown-lite";
import { messages } from "@/src/shared/messages";
import { trainingMessages } from "@/src/shared/training-messages";
import { useDemo } from "./store";
import { addRecord, applyCourseAction, demoAttendees, demoCourses, saveDemoCourse } from "./training";

const courseHref = (id: string) => `/training/view?id=${encodeURIComponent(id)}`;
const editHref = (id: string) => `/training/edit?id=${encodeURIComponent(id)}`;

function useTraining() {
  const { state, actor, locale, updateTraining } = useDemo();
  const run: RunCourseAction = async (courseId, action) => {
    const code = state.courses.find((course) => course.id === courseId)?.code;
    const latest = state.trainingRecords.find((item) => item.userId === actor.id && item.courseId === code);
    if (action.action === "complete" && latest?.revoked) return "受講記録が取り消されています。OSPO に連絡してください";
    updateTraining((current) => applyCourseAction(current, actor.id, courseId, action));
    return null;
  };
  const manages = actor.capabilities.has("training.manage");
  const courses = demoCourses(state, actor.id).filter((course) => manages || course.status === "published");
  return { state, actor, locale, updateTraining, run, manages, courses, canReport: actor.capabilities.has("training.report.own"), m: trainingMessages(locale) };
}

export function TrainingView() {
  const { state, actor, locale, updateTraining, run, manages, courses, canReport, m } = useTraining();
  const c = messages(locale);
  return (
    <>
      <h1>{m.title}</h1>
      <p className="lede">{m.lede}</p>
      <CourseList courses={courses.filter((course) => course.status === "published")} canReport={canReport} run={run} hrefFor={courseHref} />
      <TrainingHistory locale={locale} records={state.trainingRecords.filter((item) => item.userId === actor.id)} titles={Object.fromEntries(courses.map((course) => [course.code, course.title]))} />
      {manages ? (
        <section className="stack" style={{ marginTop: 32 }}>
          <h2>{m.manage}</h2>
          <p className="muted">{m.attendanceWhy}</p>
          <ul className="attendees">
            {courses.map((course) => (
              <li key={course.id}>
                <span>
                  <Link href={courseHref(course.id)}>{course.title}</Link> <span className="muted">{course.code} · {m.status[course.status]}{course.required ? ` · ${m.required}` : ""}</span>
                </span>
                <Link className="btn" href={editHref(course.id)}>
                  {m.edit}
                </Link>
              </li>
            ))}
          </ul>
          <p>
            <Link className="btn primary" href="/training/new">
              {m.add}
            </Link>
          </p>
          <h2>{m.roster}</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{c.name}</th>
                  <th>{m.course}</th>
                  <th>{c.trainingStatus}</th>
                  <th>{c.due}</th>
                  <th>{c.recordAction}</th>
                </tr>
              </thead>
              <tbody>
                {state.users.flatMap((user) =>
                  demoCourses(state, user.id)
                    .filter((course) => course.required && course.status === "published")
                    .map((course) => (
                      <tr key={user.id + course.id}>
                        <td data-label={c.name}>{user.name}</td>
                        <td data-label={m.course}>{course.title}</td>
                        <td data-label={c.trainingStatus}>{m.state[course.state]}</td>
                        <td data-label={c.due}>{course.expiresOn ?? c.dash}</td>
                        <td data-label={c.recordAction}>
                          {course.state === "satisfied" ? (
                            <button type="button" className="btn" onClick={() => updateTraining((current) => ({ ...current, trainingRecords: current.trainingRecords.map((item) => (item.userId === user.id && item.courseId === course.code ? { ...item, revoked: true } : item)) }))}>
                              {m.revoke}
                            </button>
                          ) : (
                            <button type="button" className="btn" onClick={() => updateTraining((current) => addRecord(current, course, user.id, "staff"))}>
                              {c.markComplete}
                            </button>
                          )}
                        </td>
                      </tr>
                    )),
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
}

export function CourseViewPage() {
  const id = useSearchParams().get("id");
  const { state, run, manages, courses, canReport, m } = useTraining();
  const course = courses.find((item) => item.id === id);
  if (!course) return <p>{m.empty}</p>;
  return (
    <>
      <p className="eyebrow">
        <Link href="/training">{m.title}</Link>
      </p>
      <div className="heading-row">
        <h1>{course.title}</h1>
        {manages ? (
          <Link className="btn" href={editHref(course.id)}>
            {m.edit}
          </Link>
        ) : null}
      </div>
      <CourseDetail course={course} bodyHtml={course.body ? renderMarkdownLite(course.body) : ""} canReport={canReport} attendees={manages ? demoAttendees(state, course) : null} run={run} fileHref={() => null} />
    </>
  );
}

export function CourseEditPage({ create = false }: { create?: boolean }) {
  const id = useSearchParams().get("id");
  const { updateTraining, manages, courses, m } = useTraining();
  const course = create ? undefined : courses.find((item) => item.id === id);
  if (!manages || (!create && !course)) return <p>{m.empty}</p>;
  const names = new Map<string, string>();
  const transport: CourseTransport = {
    async save(input, target) {
      const saved = target?.id ?? `course-${Date.now()}`;
      updateTraining((current) => saveDemoCourse(current, saved, input, names));
      return { id: saved };
    },
    async upload(file) {
      const added = `file-${Date.now()}`;
      names.set(added, file.name);
      return { file: { id: added, name: file.name, mediaType: file.type, size: file.size, missing: false } };
    },
  };
  return (
    <>
      <p className="eyebrow">
        <Link href="/training">{m.title}</Link>
      </p>
      <h1>{course?.title ?? m.add}</h1>
      <p className="muted">{m.demoFile}</p>
      <CourseForm key={`${course?.id}-${course?.version}`} course={course} maxMegabytes={1024} transport={transport} hrefFor={courseHref} />
    </>
  );
}

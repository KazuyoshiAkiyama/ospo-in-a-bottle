// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { CourseList } from "@/components/course-views";
import { TrainingHistory } from "@/components/training-history";
import { TrainingBoard } from "@/components/training-board";
import { can } from "@/src/server/authorize";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { canRecordTraining, listTraining, listTrainingRoster } from "@/src/server/training";
import { listCourses } from "@/src/server/training-courses";
import { trainingMessages } from "@/src/shared/training-messages";

export default async function TrainingPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string; q?: string; status?: string; department?: string; page?: string }>;
}) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const m = trainingMessages(locale);
    const params = await searchParams;
    const courses = await listCourses(actor);
    const rostered = courses.filter((course) => course.status !== "draft");
    const manages = canRecordTraining(actor);
    const query = { course: rostered.find((course) => course.code === params.course)?.code ?? rostered[0]?.code ?? "", q: params.q ?? "", status: params.status ?? "", department: params.department ?? "" };
    const roster = manages && rostered.length > 0 ? await listTrainingRoster(actor, { ...query, page: Number(params.page ?? "1") || 1 }) : null;
    return (
      <>
        <h1>{m.title}</h1>
        <p className="lede">{m.lede}</p>
        <CourseList courses={courses.filter((course) => course.status === "published")} canReport={can(actor, "training.report.own")} />
        {can(actor, "training.read.own") ? <TrainingHistory locale={locale} records={await listTraining(actor, true)} titles={Object.fromEntries(courses.map((course) => [course.code, course.title]))} /> : null}
        {manages ? (
          <section className="stack" style={{ marginTop: 32 }}>
            <h2>{m.manage}</h2>
            <p className="muted">{m.attendanceWhy}</p>
            <ul className="attendees">
              {courses.map((course) => (
                <li key={course.id}>
                  <span>
                    <Link href={`/training/${course.id}`}>{course.title}</Link> <span className="muted">{course.code} · {m.status[course.status]}{course.required ? ` · ${m.required}` : ""}</span>
                  </span>
                  <Link className="btn" href={`/training/${course.id}/edit`}>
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
            {roster ? (
              <>
                <h2>{m.roster}</h2>
                <TrainingBoard roster={roster} query={{ ...query, course: roster.course }} courses={rostered.map(({ code, title }) => ({ code, title }))} />
              </>
            ) : null}
          </section>
        ) : null}
      </>
    );
  });
}

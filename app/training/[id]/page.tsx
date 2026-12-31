// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { notFound } from "next/navigation";
import { CourseDetail } from "@/components/course-views";
import { can } from "@/src/server/authorize";
import { AppError } from "@/src/server/errors";
import { getLocale } from "@/src/server/locale";
import { renderMarkdown } from "@/src/server/markdown";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { canRecordTraining } from "@/src/server/training";
import { attendeesOf, getCourse } from "@/src/server/training-courses";
import { trainingMessages } from "@/src/shared/training-messages";

export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const m = trainingMessages(locale);
    const course = await getCourse(actor, (await params).id).catch((error: unknown) => {
      if (error instanceof AppError && error.status === 404) return null;
      throw error;
    });
    if (!course) notFound();
    const manages = canRecordTraining(actor);
    return (
      <>
        <p className="eyebrow">
          <Link href="/training">{m.title}</Link>
        </p>
        <div className="heading-row">
          <h1>{course.title}</h1>
          {manages ? (
            <Link className="btn" href={`/training/${course.id}/edit`}>
              {m.edit}
            </Link>
          ) : null}
        </div>
        <CourseDetail
          course={course}
          bodyHtml={course.body ? renderMarkdown(course.body) : ""}
          canReport={can(actor, "training.report.own")}
          attendees={manages && course.kind === "in_person" ? await attendeesOf(actor, course.id) : null}
        />
      </>
    );
  });
}

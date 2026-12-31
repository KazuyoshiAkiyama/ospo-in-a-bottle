// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { notFound } from "next/navigation";
import { CourseForm } from "@/components/course-form";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { canRecordTraining } from "@/src/server/training";
import { maxFileBytes } from "@/src/server/training-files";
import { trainingMessages } from "@/src/shared/training-messages";

export default async function NewCoursePage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    if (!canRecordTraining(actor)) notFound();
    const m = trainingMessages(locale);
    return (
      <>
        <p className="eyebrow">
          <Link href="/training">{m.title}</Link>
        </p>
        <h1>{m.add}</h1>
        <CourseForm maxMegabytes={Math.floor(maxFileBytes() / 1024 ** 2)} />
      </>
    );
  });
}

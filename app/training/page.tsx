// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { InfoTip } from "@/components/info-tip";
import { OwnTraining } from "@/components/own-training";
import { TrainingBoard } from "@/components/training-board";
import { can } from "@/src/server/authorize";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { getSettings } from "@/src/server/settings";
import { canRecordTraining, listTraining, listTrainingRoster, tokyoToday } from "@/src/server/training";
import { messages } from "@/src/shared/messages";

export default async function TrainingPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; department?: string; page?: string }>;
}) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const m = messages(locale);
    const params = await searchParams;
    const writer = canRecordTraining(actor);
    const query = {
      q: params.q ?? "",
      status: params.status ?? "",
      department: params.department ?? "",
    };
    const roster = writer
      ? await listTrainingRoster(actor, { ...query, page: Number(params.page ?? "1") || 1 })
      : null;
    const own = await listTraining(actor, true);
    const settings = await getSettings();
    const today = tokyoToday();
    const latest = own.find((record) => record.courseId === settings.education.courseId) ?? own[0];
    const status = !latest ? m.trainingMissing : latest.expiresOn < today ? m.trainingExpired : m.trainingSatisfied;
    return (
      <>
        <div className="heading-row">
          <h1>{m.pageTraining}</h1>
          <InfoTip text={m.tipTraining} />
        </div>
        {can(actor, "training.read.own") ? (
          <OwnTraining
            locale={locale}
            courseId={settings.education.courseId}
            guideUrl={settings.education.guideUrl}
            status={status}
            expiresOn={latest?.expiresOn ?? null}
            records={own}
          />
        ) : null}
        {roster ? (
          <>
            <h2 style={{ marginTop: 24 }}>{m.trainingRoster}</h2>
            <TrainingBoard roster={roster} query={query} />
          </>
        ) : null}
      </>
    );
  });
}

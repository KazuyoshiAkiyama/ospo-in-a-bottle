import { InfoTip } from "@/components/info-tip";
import { TrainingBoard } from "@/components/training-board";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { canRecordTraining, listTraining, listTrainingRoster } from "@/src/server/training";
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
    const own = writer ? [] : await listTraining(actor);
    return (
      <>
        <div className="heading-row">
          <h1>{m.pageTraining}</h1>
          <InfoTip text={m.tipTraining} />
        </div>
        {roster ? <TrainingBoard roster={roster} query={query} /> : null}
        {!writer ? <p className="muted">{m.ownTrainingOnly}</p> : null}
        {!writer && own.length === 0 ? <p className="muted">{m.emptyTraining}</p> : null}
        {!writer && own.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{m.course}</th>
                  <th>{m.completedOn}</th>
                  <th>{m.due}</th>
                </tr>
              </thead>
              <tbody>
                {own.map((record) => (
                  <tr key={record.id}>
                    <td data-label={m.course}>{record.courseId}</td>
                    <td data-label={m.completedOn}>{record.completedOn}</td>
                    <td data-label={m.due}>{record.expiresOn}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </>
    );
  });
}

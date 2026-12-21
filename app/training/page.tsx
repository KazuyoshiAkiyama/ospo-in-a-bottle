import { InfoTip } from "@/components/info-tip";
import { TrainingForm } from "@/components/training-form";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { getSettings } from "@/src/server/settings";
import { listTraining, canRecordTraining } from "@/src/server/training";
import { listActiveUsers } from "@/src/server/users";
import { formatDateTime } from "@/src/shared/format";
import { messages } from "@/src/shared/messages";

export default async function TrainingPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const m = messages(locale);
  const settings = await getSettings();
  const records = await listTraining(actor);
  const writer = canRecordTraining(actor);
  const users = writer ? (await listActiveUsers()).map((user) => ({ id: user.id, name: user.name })) : [];
  return (
    <>
      <div className="heading-row">
        <h1>{m.pageTraining}</h1>
        <InfoTip text={m.tipTraining} />
      </div>
      <p className="muted">{m.validityMonths}: {settings.education.validityMonths} · {m.recordedBy}: OSPO</p>
      {writer ? <TrainingForm users={users} courseId={settings.education.courseId} /> : <p>{m.ownTrainingOnly}</p>}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>{m.trainingRecords}</h2>
        {records.length === 0 ? <p className="muted">{m.emptyTraining}</p> : null}
        {records.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{m.person}</th>
                  <th>{m.course}</th>
                  <th>{m.completedOn}</th>
                  <th>{m.due}</th>
                  <th>{m.recordedBy}</th>
                </tr>
              </thead>
              <tbody>
                {records.map((record) => (
                  <tr key={record.id}>
                    <td data-label={m.person}>{record.userName}</td>
                    <td data-label={m.course}>{record.courseId}</td>
                    <td data-label={m.completedOn}>{record.completedOn}</td>
                    <td data-label={m.due}>{record.expiresOn}</td>
                    <td data-label={m.recordedBy}>
                      {record.recordedByName}
                      <span className="muted"> {formatDateTime(record.createdAt)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </>
  );
  });
}

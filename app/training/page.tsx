import { TrainingForm } from "@/components/training-form";
import { requireActor } from "@/src/server/page-actor";
import { getSettings } from "@/src/server/settings";
import { listTraining, canRecordTraining } from "@/src/server/training";
import { listActiveUsers } from "@/src/server/users";
import { formatDateTime } from "@/src/shared/format";

export default async function TrainingPage() {
  const actor = await requireActor();
  const settings = await getSettings();
  const records = await listTraining(actor);
  const writer = canRecordTraining(actor);
  const users = writer ? (await listActiveUsers()).map((user) => ({ id: user.id, name: user.name })) : [];
  return (
    <>
      <h1>研修</h1>
      <p className="lede">
        公開申請と、初めての貢献申請は、コース {settings.education.courseId} の受講記録が必要です。記録は OSPO が登録します。
      </p>
      {writer ? <TrainingForm users={users} courseId={settings.education.courseId} /> : <p>自分の受講状況だけ表示しています。</p>}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>受講記録</h2>
        {records.length === 0 ? <p className="muted">まだ記録がありません。</p> : null}
        {records.length > 0 ? (
          <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>利用者</th>
                <th>コース</th>
                <th>受講日</th>
                <th>期限</th>
                <th>登録者</th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => (
                <tr key={record.id}>
                  <td>{record.userName}</td>
                  <td>{record.courseId}</td>
                  <td>{record.completedOn}</td>
                  <td>{record.expiresOn}</td>
                  <td>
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
}

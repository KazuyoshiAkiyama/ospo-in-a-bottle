import Link from "next/link";
import { QualificationApplyForm } from "@/components/prereview-forms";
import { requireActor } from "@/src/server/page-actor";
import { listQualifications } from "@/src/server/prereview";
import { hasRole } from "@/src/server/workflow";

export default async function QualificationsPage() {
  const actor = await requireActor();
  const items = await listQualifications(actor);
  const canApply = hasRole(actor, "developer") || hasRole(actor, "admin");
  return (
    <>
      <h1>貢献者資格</h1>
      <p className="lede">資格があると、事前承認のプロジェクトへの範囲内の貢献は届け出で足ります。</p>
      {canApply ? (
        <div style={{ marginTop: 16 }}>
          <QualificationApplyForm />
        </div>
      ) : null}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>一覧</h2>
        {items.length === 0 ? <p className="muted">まだ資格がありません。</p> : null}
        {items.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>申請者</th>
                  <th>状態</th>
                  <th>期限</th>
                  <th>上長</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link href={`/qualifications/${item.id}`}>{item.developerName}</Link>
                    </td>
                    <td>{item.statusLabel}</td>
                    <td>{item.expiresOn ?? "—"}</td>
                    <td>{item.managerName}</td>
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

import Link from "next/link";
import { notFound } from "next/navigation";
import { QualificationActions } from "@/components/prereview-forms";
import { AppError } from "@/src/server/errors";
import { requireActor } from "@/src/server/page-actor";
import { getQualificationRecord, qualificationChoices } from "@/src/server/prereview";
import { getSettings } from "@/src/server/settings";

export default async function QualificationPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { id } = await params;
  const settings = await getSettings();
  try {
    const item = await getQualificationRecord(actor, id);
    const choices = qualificationChoices(actor, item, settings.prereview.qualificationManagerConsent);
    const canRenew = item.effectiveStatus === "expired" && actor.id === item.developerId;
    return (
      <>
        <p className="eyebrow">
          <Link href="/qualifications">資格</Link>
        </p>
        <h1>{item.developerName}</h1>
        <p className="lede">{item.statusLabel}</p>
        <section className="card" style={{ marginTop: 16 }}>
          <dl className="facts">
            <dt>上長</dt>
            <dd>{item.managerName}</dd>
            <dt>期限</dt>
            <dd>{item.expiresOn ?? "未付与"}</dd>
            <dt>業務アカウント</dt>
            <dd>{item.accountUsageConfirmed ? "確認済み" : "未確認"}</dd>
            <dt>利益相反</dt>
            <dd>{item.conflictOfInterest ? "あり" : "なし"}</dd>
            <dt>CLA</dt>
            <dd>{item.claSigningAuthority ? "署名権限あり" : "なし"}</dd>
            <dt>補足</dt>
            <dd>{item.note || "—"}</dd>
            {item.renewedFrom ? (
              <>
                <dt>更新元</dt>
                <dd>
                  <Link href={`/qualifications/${item.renewedFrom}`}>前の資格</Link>
                </dd>
              </>
            ) : null}
          </dl>
        </section>
        <div style={{ marginTop: 16 }}>
          <QualificationActions qualificationId={item.id} lockVersion={item.lockVersion} choices={choices} canRenew={canRenew} />
        </div>
      </>
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  }
}

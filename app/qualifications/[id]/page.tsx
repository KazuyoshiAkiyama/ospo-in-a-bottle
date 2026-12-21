import Link from "next/link";
import { notFound } from "next/navigation";
import { QualificationActions } from "@/components/prereview-forms";
import { AppError } from "@/src/server/errors";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { getQualificationRecord, qualificationChoices } from "@/src/server/prereview";
import { getSettings } from "@/src/server/settings";
import { messages, qualificationStatusLabel } from "@/src/shared/messages";

export default async function QualificationPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const locale = await getLocale();
  const m = messages(locale);
  const { id } = await params;
  const settings = await getSettings();
  try {
    const item = await getQualificationRecord(actor, id);
    const choices = qualificationChoices(actor, item, settings.prereview.qualificationManagerConsent);
    const canRenew = item.effectiveStatus === "expired" && actor.id === item.developerId;
    return (
      <>
        <p className="eyebrow">
          <Link href="/qualifications">{m.qualifications}</Link>
        </p>
        <h1>{item.developerName}</h1>
        <p className="lede">{qualificationStatusLabel(item.effectiveStatus, locale)}</p>
        <section className="card" style={{ marginTop: 16 }}>
          <dl className="facts">
            <dt>{m.roleManager}</dt>
            <dd>{item.managerName}</dd>
            <dt>{m.due}</dt>
            <dd>{item.expiresOn ?? m.notGranted}</dd>
            <dt>{m.workAccount}</dt>
            <dd>{item.accountUsageConfirmed ? m.confirmed : m.unconfirmed}</dd>
            <dt>{m.conflict}</dt>
            <dd>{item.conflictOfInterest ? m.yes : m.no}</dd>
            <dt>{m.cla}</dt>
            <dd>{item.claSigningAuthority ? m.claYes : m.no}</dd>
            <dt>{m.note}</dt>
            <dd>{item.note || m.dash}</dd>
            {item.renewedFrom ? (
              <>
                <dt>{m.renewedQualification}</dt>
                <dd>
                  <Link href={`/qualifications/${item.renewedFrom}`}>{m.previousQualification}</Link>
                </dd>
              </>
            ) : null}
          </dl>
        </section>
        <div style={{ marginTop: 16 }}>
          <QualificationActions
            qualificationId={item.id}
            lockVersion={item.lockVersion}
            choices={choices}
            canRenew={canRenew}
            status={item.status}
          />
        </div>
      </>
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    console.error(error instanceof Error ? error.message : "qualification page failed");
    return <p>{m.errorTitle}</p>;
  }
}

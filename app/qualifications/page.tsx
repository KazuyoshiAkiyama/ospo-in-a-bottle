import Link from "next/link";
import { QualificationApplyForm } from "@/components/prereview-forms";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { listQualifications } from "@/src/server/prereview";
import { hasRole } from "@/src/server/workflow";
import { messages, qualificationStatusLabel } from "@/src/shared/messages";

export default async function QualificationsPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const m = messages(locale);
  const items = await listQualifications(actor);
  const canApply = hasRole(actor, "developer") || hasRole(actor, "admin");
  return (
    <>
      <h1>{m.qualificationsTitle}</h1>
      <p className="lede">{m.qualificationsLede}</p>
      {canApply ? (
        <div style={{ marginTop: 16 }}>
          <QualificationApplyForm />
        </div>
      ) : null}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>{m.list}</h2>
        {items.length === 0 ? <p className="muted">{m.emptyQualifications}</p> : null}
        {items.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{m.applicant}</th>
                  <th>{m.status}</th>
                  <th>{m.due}</th>
                  <th>{m.roleManager}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td data-label={m.applicant}>
                      <Link href={`/qualifications/${item.id}`}>{item.developerName}</Link>
                    </td>
                    <td data-label={m.status}>{qualificationStatusLabel(item.effectiveStatus, locale)}</td>
                    <td data-label={m.due}>{item.expiresOn ?? m.dash}</td>
                    <td data-label={m.roleManager}>{item.managerName}</td>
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

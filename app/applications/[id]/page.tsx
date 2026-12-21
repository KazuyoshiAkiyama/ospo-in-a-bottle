import Link from "next/link";
import { notFound } from "next/navigation";
import { ApplicationEditor } from "@/components/application-editor";
import { Badge } from "@/components/badge";
import { DecisionBar } from "@/components/decision-bar";
import { ExportLinks } from "@/components/export-links";
import { RenewButton } from "@/components/renew-button";
import { getApplication } from "@/src/server/applications";
import { AppError } from "@/src/server/errors";
import { yearChoices } from "@/src/server/fiscal";
import { requireActor } from "@/src/server/page-actor";
import { getSettings } from "@/src/server/settings";
import { hasRole } from "@/src/server/workflow";
import { fiscalYearLabel, formatDateTime } from "@/src/shared/format";

export default async function ApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ version?: string }>;
}) {
  const actor = await requireActor();
  const { id } = await params;
  const query = await searchParams;
  const version = query.version ? Number(query.version) : undefined;
  try {
    const detail = await getApplication(actor, id, Number.isInteger(version) ? version : undefined);
    const settings = await getSettings();
    const years = yearChoices(settings, "edit");
    const review = detail.actions.filter((item) => item.action !== "submit") as {
      action: "approve" | "send_back" | "reject";
      label: string;
      comment: "required" | "optional";
    }[];
    const canSubmit = detail.actions.some((item) => item.action === "submit");
    const returned = detail.versions.find((item) => item.number === detail.currentVersion && item.reason === "send_back");
    const initial: Record<string, string | boolean> = {};
    for (const key of detail.form.ui.order) {
      const widget = detail.form.ui.fields[key]?.widget;
      const raw = detail.data[key];
      initial[key] = widget === "checkbox" ? raw === true : raw == null ? "" : String(raw);
    }
    return (
      <>
        <p className="eyebrow">
          <Link href="/applications">申請</Link>
        </p>
        <div className="page-head">
          <h1>{detail.title}</h1>
          <Badge status={detail.status}>{detail.statusLabel}</Badge>
        </div>
        <p className="muted">
          {detail.typeLabel} · {fiscalYearLabel(detail.fiscalYear)} · {detail.applicant.name} · 上長 {detail.manager.name}
        </p>
        <p className="muted">経路: {detail.route}</p>
        {hasRole(actor, "ospo") || hasRole(actor, "admin") ? (
          <ExportLinks
            links={[
              { href: `/api/applications/${detail.id}/export?format=docx`, label: "Word" },
              { href: `/api/applications/${detail.id}/export?format=xlsx`, label: "Excel" },
              { href: `/api/applications/${detail.id}/export?format=csv`, label: "CSV" },
              { href: `/api/applications/${detail.id}/export?format=json`, label: "JSON" },
            ]}
          />
        ) : null}
        <p className="banner">
          研修: {detail.training.label}
          {detail.training.guideUrl ? (
            <>
              {" "}
              <a href={detail.training.guideUrl}>案内</a>
            </>
          ) : null}
        </p>
        {detail.eventId ? (
          <p className="muted">
            対象のイベント: <Link href={`/events/${detail.eventId}`}>イベントを開く</Link>
          </p>
        ) : null}
        {detail.sourceTicketId ? (
          <p className="muted">
            元の問い合わせ: <Link href={`/tickets/${detail.sourceTicketId}`}>チケットを開く</Link>
          </p>
        ) : null}
        {detail.renewedFrom ? (
          <p className="muted">
            再申請元: <Link href={`/applications/${detail.renewedFrom}`}>元の申請</Link>
          </p>
        ) : null}
        {detail.status === "completed" && actor.id === detail.applicant.id ? <RenewButton id={detail.id} /> : null}
        <ol className="steps">
          {detail.steps.map((step) => (
            <li key={step.key} className={step.state}>
              {step.label}
            </li>
          ))}
        </ol>
        {detail.fiscalYearLocked ? <p className="banner locked">この年度は参照のみです。変更や承認はできません。</p> : null}
        {detail.viewingVersion !== detail.currentVersion ? (
          <p className="banner">版{detail.viewingVersion}を表示しています。最新は版{detail.currentVersion}です。</p>
        ) : null}
        {detail.status === "returned" && returned?.comment ? <p className="banner">差戻し: {returned.comment}</p> : null}
        {settings.demoMode && actor.id === detail.applicant.id && review.length > 0 ? (
          <p className="banner">デモモードです。自分の申請でも判断できます。</p>
        ) : null}
        {review.length > 0 ? <DecisionBar key={`${detail.lockVersion}-${detail.status}`} id={detail.id} lockVersion={detail.lockVersion} actions={review} /> : null}
        {detail.versions.length > 1 ? (
          <div className="versions" aria-label="版">
            {detail.versions.map((item) => (
              <Link
                key={item.number}
                href={item.number === detail.currentVersion ? `/applications/${detail.id}` : `/applications/${detail.id}?version=${item.number}`}
                aria-current={item.number === detail.viewingVersion}
              >
                版{item.number}
              </Link>
            ))}
          </div>
        ) : null}
        {detail.viewingVersion > 1 ? (
          <section className="card">
            <h2>版{detail.viewingVersion - 1}からの変更</h2>
            {detail.diff.length === 0 ? <p className="muted">まだ変更はありません。</p> : null}
            {detail.diff.map((change) => (
              <div className="diff-row" key={change.field}>
                <strong>{change.label}</strong>
                <s>{change.before}</s>
                <span>{change.after}</span>
              </div>
            ))}
          </section>
        ) : null}
        {detail.canEdit ? (
          <ApplicationEditor
            key={`${detail.lockVersion}-${detail.viewingVersion}`}
            id={detail.id}
            ui={detail.form.ui}
            initial={initial}
            fiscalYear={detail.fiscalYear}
            years={years}
            lockVersion={detail.lockVersion}
            canSubmit={canSubmit}
          />
        ) : (
          <section className="card">
            <h2>内容</h2>
            <dl className="facts">
              {detail.fields.map((field) => (
                <div key={field.key} style={{ display: "contents" }}>
                  <dt>{field.label}</dt>
                  <dd>{field.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        <section className="card" style={{ marginTop: 16 }}>
          <h2>履歴</h2>
          <ol className="history">
            {detail.history.map((item) => (
              <li key={item.id}>
                <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
                <div>
                  <strong>{item.actorName}</strong> {item.label}
                  {item.comment ? <p style={{ margin: "4px 0 0" }}>{item.comment}</p> : null}
                </div>
              </li>
            ))}
          </ol>
        </section>
      </>
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    if (error instanceof AppError && error.status === 403) return <p>この申請を見る権限がありません。</p>;
    throw error;
  }
}

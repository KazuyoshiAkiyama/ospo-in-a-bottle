// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { PersonName } from "@/components/person-name";
import { qualifiedUserIds } from "@/src/server/prereview";
import { notFound } from "next/navigation";
import { AddedFilesCard } from "@/components/added-files";
import { FieldValueView } from "@/components/field-value";
import { ApplicationEditor } from "@/components/application-editor";
import { Callout } from "@/components/callout";
import { Icon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { Badge } from "@/components/badge";
import { DecisionBar } from "@/components/decision-bar";
import { ExportLinks } from "@/components/export-links";
import { NoticeConditions } from "@/components/route-check";
import { RenewButton } from "@/components/renew-button";
import { canViewAmounts, canWriteAmounts, listAmounts } from "@/src/server/amounts";
import { canCreate, getApplication, listInbox } from "@/src/server/applications";
import { AppError } from "@/src/server/errors";
import { loadExchange } from "@/src/server/exchange";
import { projectChoices } from "@/src/server/permits";
import { yearChoices } from "@/src/server/fiscal";
import { getLocale } from "@/src/server/locale";
import { moduleEnabled } from "@/src/server/modules";
import { requireActor } from "@/src/server/page-actor";
import { getSettings } from "@/src/server/settings";
import { tokyoToday } from "@/src/server/training";
import { localizeDisplayValue, localizeFormUi } from "@/src/shared/form-ui";
import { formatDate, formatDateTime } from "@/src/shared/format";
import { actionLabel, messages, ospoCheckText, projectStatusLabel, routeText, statusLabel, stepLabel, tierLabel, trainingLabel, typeLabel } from "@/src/shared/messages";
import { formatMoney } from "@/src/shared/currencies";
import { originalText, requestMessages } from "@/src/shared/request-messages";
import { nextReviewId, REVIEW_STATUSES } from "@/src/shared/navigation";
import { noticeText } from "@/src/shared/notice";
import { textOf } from "@/src/shared/text";

export default async function ApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ version?: string }>;
}) {
  const actor = await requireActor();
  const locale = await getLocale();
  const m = messages(locale);
  const { id } = await params;
  const query = await searchParams;
  const version = query.version ? Number(query.version) : undefined;
  try {
    const detail = await getApplication(actor, id, Number.isInteger(version) ? version : undefined);
    const settings = await getSettings();
    const years = yearChoices(settings, "edit");
    const nextId = nextReviewId(await listInbox(actor), detail.id);
    const t = noticeText(locale);
    const grantEnded = Boolean(detail.policy.grant && detail.policy.grant.expiresOn < tokyoToday());
    const payments = detail.type === "community_membership" && canViewAmounts(actor) ? (await listAmounts(actor, { applicationId: detail.id })).items : [];
    const review = detail.actions.flatMap(({ action, comment }) => (action === "submit" ? [] : [{ action, comment }]));
    const judging = (REVIEW_STATUSES as readonly string[]).includes(detail.status) && review.some((item) => item.action !== "report");
    const canSubmit = detail.actions.some((item) => item.action === "submit");
    const returned = detail.versions.find((item) => item.number === detail.currentVersion && item.reason === "send_back");
    const canExport = detail.viewingVersion === detail.currentVersion;
    const ui = localizeFormUi(detail.form.ui, locale, loadExchange().homeCurrency);
    const later = detail.form.ui.order.flatMap((key) => {
      const field = ui.fields[key];
      const files = detail.addedFiles.find((item) => item.field === key)?.files ?? [];
      return field?.later && (detail.canAddFiles || files.length > 0) ? [{ key, label: field.label, help: field.help, template: field.template, files }] : [];
    });
    const fileHref = (file: string) => `/api/applications/${detail.id}/files/${file}`;
    return (
      <>
        <p className="eyebrow">
          <Link href="/applications">{m.applications}</Link>
        </p>
        <div className="page-head">
          <h1>{detail.title}</h1>
          <Badge status={detail.status}>{statusLabel(detail.status, locale)}</Badge>
        </div>
        <p className="meta">
          <span>{typeLabel(detail.type, locale)}</span>
          <span>{m.fiscalYear(detail.fiscalYear)}</span>
          <PersonName name={detail.applicant.name} qualified={(await qualifiedUserIds()).has(detail.applicant.id)} locale={locale} />
          {detail.manager ? (
            <span>
              {m.roleManager} {detail.manager.name}
            </span>
          ) : null}
        </p>
        <div className="heading-row">
          <span className="muted">{m.routeLabel}</span>
          <InfoTip text={routeText(detail.policy, locale)} />
        </div>
        {canExport ? (
          <ExportLinks
            links={[
              { href: `/api/applications/${detail.id}/export?format=docx`, label: m.exportWord },
              { href: `/api/applications/${detail.id}/export?format=xlsx`, label: m.exportExcel },
              { href: `/api/applications/${detail.id}/export?format=csv`, label: m.exportCsv },
              { href: `/api/applications/${detail.id}/export?format=json`, label: m.exportJson },
            ]}
          />
        ) : null}
        {detail.training.state === "satisfied" || detail.training.state === "not_required" ? (
          <p className="muted">
            {m.trainingStatus}: {trainingLabel(detail.training.state, locale)}
          </p>
        ) : null}
        {detail.eventId && moduleEnabled("events") ? (
          <p className="muted">
            {m.eventTarget}: <Link href={`/events/${detail.eventId}`}>{m.openEvent}</Link>
          </p>
        ) : null}
        {detail.sourceTicketId ? (
          <p className="muted">
            {m.sourceTicket}: <Link href={`/tickets/${detail.sourceTicketId}`}>{m.openTicket}</Link>
          </p>
        ) : null}
        {detail.renewedFrom ? (
          <p className="muted">
            {m.renewedFrom}: <Link href={`/applications/${detail.renewedFrom}`}>{m.originalApplication}</Link>
          </p>
        ) : null}
        {detail.project !== undefined ? (
          <p className="wrap-anywhere">
            {t.target}:{" "}
            {detail.project ? (
              <>
                <Link href={`/projects/${detail.project.id}`}>{detail.project.name}</Link> · {detail.project.repoUrl} · {tierLabel(detail.project.tier, locale)} · {projectStatusLabel(detail.project.status, locale)}
                {detail.project.conditions ? ` · ${t.scopeNote(detail.project.conditions)}` : ""}
              </>
            ) : t.notRegistered}
          </p>
        ) : null}
        {detail.status === "completed" && detail.policy.grant ? (
          <p className={grantEnded ? "banner" : "muted"}>{grantEnded ? t.grantEnded(detail.policy.grant.expiresOn) : t.grantUntil(detail.policy.grant.expiresOn)}</p>
        ) : null}
        {detail.status === "completed" && actor.id === detail.applicant.id ? <RenewButton id={detail.id} /> : null}
        {canCreate(actor) ? <RenewButton id={detail.id} action="copy" /> : null}
        {detail.status === "completed" && detail.type === "community_membership" && canViewAmounts(actor) ? (
          <section className="card">
            <h2>{m.paymentsTitle}</h2>
            {payments.length === 0 ? <p className="muted">{m.noPayment}</p> : null}
            {payments.map((item) => (
              <p key={item.id}>
                {formatDate(item.occurredOn)} · {formatMoney(item.amount, item.currency)}{item.original ? ` (${originalText(item.original, item.currency, locale)})` : ""} · {m.referenceNo} {item.referenceNo}
              </p>
            ))}
            {canWriteAmounts(actor) ? <Link className="btn" href={`/amounts/new?application=${detail.id}`}>{m.recordPayment}</Link> : null}
          </section>
        ) : null}
        <ol className="steps">
          {detail.steps.map((step) => (
            <li key={step.key} className={step.state}>
              {stepLabel(step.key, locale)}
            </li>
          ))}
        </ol>
        {detail.notice ? (
          <section className="card">
            <h2>{noticeText(locale).filed}</h2>
            <p className="muted">{noticeText(locale).filedBody}</p>
            {detail.notice.spotCheck ? <p><strong>{noticeText(locale).spotCheck}</strong></p> : null}
            <NoticeConditions conditions={detail.notice.conditions} locale={locale} />
            {review.length > 0 ? <p className="muted">{noticeText(locale).sendBackNote}</p> : null}
          </section>
        ) : null}
        {detail.fiscalYearLocked ? <Callout title={m.yearLocked} /> : null}
        {detail.training.state === "missing" || detail.training.state === "expired" ? (
          <Callout title={`${trainingLabel(detail.training.state, locale)} · ${m.criticalTraining}`}>
            {m.trainingUnlock}
            {detail.training.courseHref ? (
              <>
                {" "}
                <Link href={detail.training.courseHref}>{m.navTraining}</Link>
              </>
            ) : null}
          </Callout>
        ) : null}
        {detail.provisional ? (
          <Callout title={requestMessages(locale).lastApprovalWaits}>
            <Link href="/projects">{m.navProjects}</Link>
          </Callout>
        ) : null}
        {detail.status === "legal_review" ? <Callout icon="shield" title={m.criticalLegal} /> : null}
        {judging ? (
          <section className="card">
            <div className="heading-row">
              <h2>{detail.status === "legal_review" ? m.reviewLegal : detail.status === "ospo_review" ? m.reviewOspo : m.reviewManager}</h2>
              <InfoTip text={detail.status === "legal_review" ? m.checkLegal : detail.status === "ospo_review" ? ospoCheckText(detail.type, locale) : m.checkManager} />
            </div>
            <p className="account-row">
              <Icon name="check" />
              {detail.status === "legal_review" ? m.checkLegal : detail.status === "ospo_review" ? ospoCheckText(detail.type, locale) : m.checkManager}
            </p>
          </section>
        ) : null}
        {detail.viewingVersion !== detail.currentVersion ? (
          <p className="banner">{m.viewingVersion(detail.viewingVersion, detail.currentVersion)}</p>
        ) : null}
        {detail.status === "returned" && returned?.comment ? (
          <p className="banner">
            {m.returnedNote}: {returned.comment}
          </p>
        ) : null}
        {settings.demoMode && actor.id === detail.applicant.id && judging ? <p className="banner">{m.demoSelfReview}</p> : null}
        {review.length > 0 ? <DecisionBar key={`${detail.lockVersion}-${detail.status}`} id={detail.id} lockVersion={detail.lockVersion} actions={review} /> : null}
        {review.length === 0 && nextId ? (
          <p>
            <Link className="btn primary" href={`/applications/${nextId}`}>
              {m.nextPending}
            </Link>
          </p>
        ) : null}
        {detail.versions.length > 1 ? (
          <div className="versions" aria-label={m.versions}>
            {detail.versions.map((item) => (
              <Link
                key={item.number}
                href={item.number === detail.currentVersion ? `/applications/${detail.id}` : `/applications/${detail.id}?version=${item.number}`}
                aria-current={item.number === detail.viewingVersion}
              >
                {m.versionN(item.number)}
              </Link>
            ))}
          </div>
        ) : null}
        {detail.viewingVersion > 1 ? (
          <section className="card">
            <div className="heading-row">
              <h2>{m.changesFrom(detail.viewingVersion - 1)}</h2>
              <InfoTip text={m.sendBackHint} />
            </div>
            {detail.diff.length === 0 ? <p className="muted">{m.noChanges}</p> : null}
            {detail.diff.map((change) => (
              <div className="diff-row" key={change.field}>
                <strong>{textOf(detail.form.ui.fields[change.field]?.label, locale, change.field)}</strong>
                <s>{localizeDisplayValue(detail.form.ui.fields[change.field], change.before, locale)}</s>
                <span>{localizeDisplayValue(detail.form.ui.fields[change.field], change.after, locale)}</span>
              </div>
            ))}
          </section>
        ) : null}
        {detail.canEdit ? (
          <ApplicationEditor
            key={`${detail.lockVersion}-${detail.viewingVersion}`}
            id={detail.id}
            ui={ui}
            saved={detail.data}
            tools={{ projects: await projectChoices(actor) }}
            fiscalYear={detail.fiscalYear}
            years={years}
            lockVersion={detail.lockVersion}
            canSubmit={canSubmit}
            managers={detail.policy.managerRequired ? detail.managers : undefined}
            managerId={detail.manager?.id ?? actor.managerId}
          />
        ) : (
          <section className="card">
            <h2>{m.contents}</h2>
            <dl className="facts">
              {detail.fields.filter((field) => detail.form.ui.fields[field.key]?.later !== "only").map((field) => (
                <div key={field.key} style={{ display: "contents" }}>
                  <dt>{textOf(detail.form.ui.fields[field.key]?.label, locale, field.key)}</dt>
                  <dd><FieldValueView field={detail.form.ui.fields[field.key]} data={detail.data} name={field.key} shown={field.value} locale={locale} fileHref={fileHref} /></dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {later.length > 0 ? <AddedFilesCard id={detail.id} fields={later} canAdd={detail.canAddFiles} /> : null}
        <section className="card" style={{ marginTop: 16 }}>
          <h2>{m.history}</h2>
          <ol className="history">
            {detail.history.map((item) => (
              <li key={item.id}>
                <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
                <div>
                  <strong>{item.actorName}</strong> {actionLabel(item.action, locale)}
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
    if (error instanceof AppError && error.status === 403) return <p>{m.forbiddenView}</p>;
    console.error(error instanceof Error ? error.message : "application page failed");
    return <p>{m.errorTitle}</p>;
  }
}

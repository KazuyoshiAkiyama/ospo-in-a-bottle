// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { notFound } from "next/navigation";
import { Callout } from "@/components/callout";
import { ExternalLink } from "@/components/external-link";
import { Icon, platformIcon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { QualificationActions } from "@/components/prereview-forms";
import { QualificationEditForm } from "@/components/qualification-forms";
import { loadQualificationCatalog } from "@/src/server/config";
import { AppError } from "@/src/server/errors";
import { getLocale } from "@/src/server/locale";
import { listManagers } from "@/src/server/managers";
import { sql } from "@/src/server/db";
import { requireActor } from "@/src/server/page-actor";
import { getQualificationRecord, qualificationChoices } from "@/src/server/prereview";
import { reviewsQualification } from "@/src/server/qualification-profile";
import { formatDate } from "@/src/shared/format";
import { getSettings } from "@/src/server/settings";
import { PersonName } from "@/components/person-name";
import { seesAllQualifications } from "@/src/shared/navigation";
import { messages, qualificationStatusLabel } from "@/src/shared/messages";

export default async function QualificationPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const locale = await getLocale();
  const m = messages(locale);
  const { id } = await params;
  const settings = await getSettings();
  try {
    const item = await getQualificationRecord(actor, id);
    const choices = qualificationChoices(actor, item, settings);
    const own = actor.id === item.developerId;
    const seesAll = seesAllQualifications(actor.capabilities);
    const canRenew = item.effectiveStatus === "expired" && actor.id === item.developerId;
    const catalog = loadQualificationCatalog();
    const platforms = catalog.platforms.map((entry) => ({ id: entry.id, label: entry.label[locale] }));
    const scopes = catalog.scopes.map((entry) => ({ id: entry.id, label: entry.label[locale] }));
    const staff = reviewsQualification(actor, item.developerId, settings.demoMode);
    const canEdit = staff || (actor.id === item.developerId && (item.status === "draft" || item.status === "returned"));
    const editsManager = settings.prereview.qualificationManagerConsent && actor.id === item.developerId;
    const managers = (canEdit || canRenew) && editsManager ? await listManagers({ query: sql }, actor.id, "qualification.review.manager") : undefined;
    return (
      <>
        <p className="eyebrow">
          {seesAll ? <Link href="/qualifications">{m.qualifications}</Link> : own ? <Link href="/account#qualification">{m.navAccount}</Link> : <Link href="/">{m.navHome}</Link>}
        </p>
        <div className="heading-row">
          <h1>
            <PersonName name={item.developerName} qualified={item.effectiveStatus === "qualified"} locale={locale} />
          </h1>
          <InfoTip text={m.tipScope} />
        </div>
        <p className="lede">{qualificationStatusLabel(item.effectiveStatus, locale)}</p>
        <p className="muted">{m.qualificationsLede}</p>
        {own ? null : <p className="muted">{seesAll ? m.allQualificationsWhy : m.assignedQualificationWhy}</p>}
        {settings.education.requiredQualification && item.trainingState !== "satisfied" ? <Callout title={m.criticalTraining}>{m.trainingUnlock}</Callout> : null}
        {item.effectiveStatus === "suspended" ? (
          <Callout title={`${m.qualSuspended} · ${item.suspendedAt ? formatDate(item.suspendedAt) : ""}`}>
            {m.suspendReason}: {item.suspendReason}
            {own ? <><br />{m.suspendedNext}</> : null}
          </Callout>
        ) : null}
        <section className="card" style={{ marginTop: 16 }}>
          <dl className="facts">
            <dt>{m.scopes}</dt>
            <dd>{item.scopes.map((scope) => scopes.find((entry) => entry.id === scope)?.label ?? scope).join(" / ") || m.dash}</dd>
            <dt>{m.trainingStatus}</dt>
            <dd>
              {item.trainingState === "satisfied" ? m.trainingSatisfied : item.trainingState === "expired" ? m.trainingExpired : m.trainingMissing}
              {item.trainingExpiresOn ? ` · ${item.trainingExpiresOn}` : ""}
            </dd>
            <dt>{m.expiresOn}</dt>
            <dd>{item.expiresOn ?? m.notGranted}</dd>
            <dt>{m.approver}</dt>
            <dd>{item.approverName || m.dash}</dd>
            <dt>{m.roleManager}</dt>
            <dd>{item.managerName || m.dash}</dd>
            <dt className="heading-row">
              {m.claDco}
              <InfoTip text={m.tipCla} />
            </dt>
            <dd>{item.claSigningAuthority ? m.claYes : m.no}</dd>
            <dt>{m.reviewNotes}</dt>
            <dd>{item.reviewNotes || m.dash}</dd>
            <dt>{m.note}</dt>
            <dd>{item.note || m.dash}</dd>
          </dl>
        </section>
        <section className="card stack" style={{ marginTop: 16 }}>
          <div className="heading-row">
            <h2>{m.platform}</h2>
            <InfoTip text={m.tipCompanyEmail} />
          </div>
          {item.accounts.length === 0 ? <p className="muted">{m.dash}</p> : null}
          {item.accounts.map((account) => (
            <div className="account-row" key={account.id}>
              <Icon name={platformIcon(account.platform)} />
              <strong>{platforms.find((entry) => entry.id === account.platform)?.label ?? account.platform}</strong>
              <span>{account.handle}</span>
              {account.profileUrl ? (
                <ExternalLink href={account.profileUrl}>{m.profileUrl}</ExternalLink>
              ) : null}
              <span className="muted">
                {m.companyEmail}: {account.companyEmailLinked ? m.yes : m.no}
              </span>
              <span className="muted">
                {m.claDco}: {account.claDcoLinked ? m.yes : m.no}
              </span>
            </div>
          ))}
        </section>
        {canEdit ? (
          <div style={{ marginTop: 16 }}>
            <QualificationEditForm
              qualificationId={item.id}
              lockVersion={item.lockVersion}
              platforms={platforms}
              scopes={scopes}
              initialScopes={item.scopes}
              initialAccounts={item.accounts.map((account) => ({
                platform: account.platform,
                handle: account.handle,
                profileUrl: account.profileUrl,
                companyEmailLinked: account.companyEmailLinked,
                claDcoLinked: account.claDcoLinked,
              }))}
              initialNotes={item.reviewNotes}
              canEditNotes={staff}
              managers={managers}
              managerId={item.managerName ? item.managerId : actor.managerId}
            />
          </div>
        ) : null}
        <div style={{ marginTop: 16 }}>
          <QualificationActions
            qualificationId={item.id}
            lockVersion={item.lockVersion}
            choices={choices}
            canRenew={canRenew}
            status={item.status}
            managers={managers}
            managerId={item.managerName ? item.managerId : actor.managerId}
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

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { Callout } from "@/components/callout";
import { ExternalLink } from "@/components/external-link";
import { Icon, platformIcon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { QualificationApplyForm } from "@/components/qualification-forms";
import { can } from "@/src/server/authorize";
import { loadQualificationCatalog } from "@/src/server/config";
import { getLocale } from "@/src/server/locale";
import { listManagers } from "@/src/server/managers";
import { sql } from "@/src/server/db";
import { getSettings } from "@/src/server/settings";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { listQualifications } from "@/src/server/prereview";
import { messages, qualificationStatusLabel } from "@/src/shared/messages";

export default async function QualificationsPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const m = messages(locale);
    const items = await listQualifications(actor);
    const catalog = loadQualificationCatalog();
    const platforms = catalog.platforms.map((item) => ({ id: item.id, label: item.label[locale] }));
    const scopes = catalog.scopes.map((item) => ({ id: item.id, label: item.label[locale] }));
    const scopeLabel = (id: string) => scopes.find((item) => item.id === id)?.label ?? id;
    const platformLabel = (id: string) => platforms.find((item) => item.id === id)?.label ?? id;
    const canApply = can(actor, "qualification.apply");
    const own = items.find((item) => item.developerId === actor.id);
    const showApply = canApply && (!own || own.status === "draft" || own.status === "returned" || own.effectiveStatus === "expired");
    const settings = await getSettings();
    const managers = settings.prereview.qualificationManagerConsent
      ? await listManagers({ query: sql }, actor.id, "qualification.review.manager")
      : undefined;
    return (
      <>
        <div className="heading-row">
          <h1>{m.qualificationsTitle}</h1>
          <InfoTip text={m.tipScope} />
        </div>
        {canApply && settings.education.requiredQualification && own?.trainingState !== "satisfied" ? (
          <Callout title={`${m.trainingMissing} · ${m.criticalTraining}`}>{m.trainingUnlock}</Callout>
        ) : null}
        {showApply ? (
          <div style={{ marginTop: 16 }}>
            <QualificationApplyForm platforms={platforms} scopes={scopes} managers={managers} managerId={actor.managerId} />
          </div>
        ) : null}
        <section className="stack" style={{ marginTop: 16 }}>
          {items.length === 0 ? <p className="muted">{m.emptyQualifications}</p> : null}
          {items.map((item) => (
            <article className="card qual-card" key={item.id}>
              <div className="heading-row">
                <Icon name="badge" />
                <Link href={`/qualifications/${item.id}`}>
                  <strong>{item.developerName}</strong>
                </Link>
                <span className="muted">{qualificationStatusLabel(item.effectiveStatus, locale)}</span>
              </div>
              <div className="scope-row">
                {item.scopes.map((scope) => (
                  <span className="scope-chip" key={scope}>
                    {scopeLabel(scope)}
                  </span>
                ))}
              </div>
              {item.accounts.map((account) => (
                <div className="account-row" key={account.id}>
                  <Icon name={platformIcon(account.platform)} />
                  <span>{platformLabel(account.platform)}</span>
                  <span>{account.handle}</span>
                  {account.profileUrl ? (
                    <ExternalLink href={account.profileUrl}>{m.profileUrl}</ExternalLink>
                  ) : null}
                  <span className="muted">
                    {m.companyEmail}: {account.companyEmailLinked ? m.yes : m.no}
                  </span>
                  <span className="muted heading-row">
                    {m.claDco}: {account.claDcoLinked ? m.yes : m.no}
                    <InfoTip text={m.tipCla} />
                  </span>
                </div>
              ))}
              <p className="muted">
                {m.trainingStatus}: {item.trainingState === "satisfied" ? m.trainingSatisfied : item.trainingState === "expired" ? m.trainingExpired : m.trainingMissing}
                {" · "}
                {m.expiresOn}: {item.expiresOn ?? m.notGranted}
                {" · "}
                {m.approver}: {item.approverName || m.dash}
              </p>
              {item.reviewNotes ? <p>{item.reviewNotes}</p> : null}
            </article>
          ))}
        </section>
      </>
    );
  });
}

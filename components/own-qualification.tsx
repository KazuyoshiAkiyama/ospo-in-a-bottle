// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Callout } from "@/components/callout";
import { InfoTip } from "@/components/info-tip";
import { QualificationCard } from "@/components/qualification-card";
import { QualificationApplyForm } from "@/components/qualification-forms";
import { can } from "@/src/server/authorize";
import { loadQualificationCatalog } from "@/src/server/config";
import { sql } from "@/src/server/db";
import { listManagers } from "@/src/server/managers";
import { listQualifications } from "@/src/server/prereview";
import { trainingFor } from "@/src/server/qualification-profile";
import { getSettings } from "@/src/server/settings";
import type { Actor } from "@/src/server/types";
import type { Locale } from "@/src/shared/locale";
import { messages } from "@/src/shared/messages";

export async function OwnQualification({ actor, locale }: { actor: Actor; locale: Locale }) {
  const m = messages(locale);
  const settings = await getSettings();
  const own = (await listQualifications(actor)).filter((item) => item.developerId === actor.id);
  const latest = own[0];
  const training = (await trainingFor([actor.id])).get(actor.id);
  const canApply = can(actor, "qualification.apply");
  const showApply = canApply && (!latest || latest.status === "draft" || latest.status === "returned" || latest.effectiveStatus === "expired" || latest.effectiveStatus === "suspended");
  const catalog = loadQualificationCatalog();
  const managers = settings.prereview.qualificationManagerConsent ? await listManagers({ query: sql }, actor.id, "qualification.review.manager") : undefined;
  return (
    <section id="qualification" className="stack" style={{ marginTop: 24 }}>
      <div className="heading-row">
        <h2>{m.qualificationsTitle}</h2>
        <InfoTip text={m.tipScope} />
      </div>
      <p className="muted">{m.qualificationsLede}</p>
      {canApply && settings.education.requiredQualification && training?.state !== "satisfied" ? (
        <Callout title={`${m.trainingMissing} · ${m.criticalTraining}`}>{m.trainingUnlock}</Callout>
      ) : null}
      {own.length === 0 ? <p className="muted">{m.emptyQualifications}</p> : null}
      {own.map((item) => <QualificationCard key={item.id} item={item} locale={locale} />)}
      {latest?.effectiveStatus === "suspended" ? <p>{m.suspendedNext}</p> : null}
      {showApply ? (
        <details>
          <summary className="btn">{m.applyQualification}</summary>
          <div style={{ marginTop: 12 }}>
            <QualificationApplyForm
              platforms={catalog.platforms.map((item) => ({ id: item.id, label: item.label[locale] }))}
              scopes={catalog.scopes.map((item) => ({ id: item.id, label: item.label[locale] }))}
              managers={managers}
              managerId={actor.managerId}
            />
          </div>
        </details>
      ) : null}
    </section>
  );
}

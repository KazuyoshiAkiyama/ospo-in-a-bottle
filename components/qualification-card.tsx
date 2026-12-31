// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { ExternalLink } from "@/components/external-link";
import { Icon, platformIcon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { PersonName } from "@/components/person-name";
import { loadQualificationCatalog } from "@/src/server/config";
import type { QualificationView } from "@/src/server/prereview";
import type { Locale } from "@/src/shared/locale";
import { messages, qualificationStatusLabel } from "@/src/shared/messages";

export function QualificationCard({ item, locale }: { item: QualificationView; locale: Locale }) {
  const m = messages(locale);
  const { platforms, scopes } = loadQualificationCatalog();
  const scopeLabel = (id: string) => scopes.find((entry) => entry.id === id)?.label[locale] ?? id;
  const platformLabel = (id: string) => platforms.find((entry) => entry.id === id)?.label[locale] ?? id;
  return (
    <article className="card qual-card">
      <div className="heading-row">
        <Link href={`/qualifications/${item.id}`}>
          <PersonName name={item.developerName} qualified={item.effectiveStatus === "qualified"} locale={locale} strong />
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
      {item.effectiveStatus === "suspended" ? <p>{m.suspendReason}: {item.suspendReason}</p> : null}
      {item.reviewNotes ? <p>{item.reviewNotes}</p> : null}
    </article>
  );
}

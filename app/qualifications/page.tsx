// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { redirect } from "next/navigation";
import { InfoTip } from "@/components/info-tip";
import { QualificationCard } from "@/components/qualification-card";
import { TitledSection } from "@/components/titled-section";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { listQualifications, listWaitingQualifications } from "@/src/server/prereview";
import { messages } from "@/src/shared/messages";
import { seesAllQualifications } from "@/src/shared/navigation";

export default async function QualificationsPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    if (!seesAllQualifications(actor.capabilities)) redirect("/account#qualification");
    const m = messages(locale);
    const [items, waiting] = await Promise.all([listQualifications(actor), listWaitingQualifications(actor)]);
    return (
      <>
        <div className="heading-row">
          <h1>{m.qualificationsTitle}</h1>
          <InfoTip text={m.tipScope} />
        </div>
        <p className="lede">{m.qualificationsLede}</p>
        <TitledSection title={m.waitingQualifications} why={m.waitingQualificationsWhy} count={waiting.length} empty={m.waitingQualificationsEmpty}>
          {waiting.map((item) => <QualificationCard key={item.id} item={item} locale={locale} />)}
        </TitledSection>
        <TitledSection title={m.allQualifications} why={m.allQualificationsWhy} count={items.length} empty={m.emptyQualifications}>
          {items.map((item) => <QualificationCard key={item.id} item={item} locale={locale} />)}
        </TitledSection>
      </>
    );
  });
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { AmountForm } from "@/components/amount-form";
import { canWriteAmounts } from "@/src/server/amounts";
import { getApplication } from "@/src/server/applications";
import { fiscalWindow, yearChoices } from "@/src/server/fiscal";
import { currentNames } from "@/src/shared/form-values";
import { loadExchange } from "@/src/server/exchange";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { getSettings } from "@/src/server/settings";
import { messages } from "@/src/shared/messages";

export default async function NewAmountPage({ searchParams }: { searchParams: Promise<{ application?: string }> }) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const m = messages(locale);
  if (!canWriteAmounts(actor)) {
    return (
      <>
        <h1>{m.manualAmountTitle}</h1>
        <p>{m.amountsDenied}</p>
      </>
    );
  }
  const { application } = await searchParams;
  const source = application ? await getApplication(actor, application) : null;
  const membership = source && source.type === "community_membership" && source.status === "completed"
    ? { applicationId: source.id, title: source.title, counterparty: String(source.data.communityName ?? ""), amount: String(currentNames(source.data).fee ?? ""), currency: String(currentNames(source.data).feeCurrency ?? "JPY") }
    : undefined;
  const settings = await getSettings();
  const years = yearChoices(settings, "edit");
  const current = fiscalWindow(settings).current;
  return (
    <>
      <p className="eyebrow">
        <Link href="/amounts">{m.amounts}</Link>
      </p>
      <h1>{m.manualEntry}</h1>
      <div style={{ maxWidth: 640, marginTop: 16 }}>
        <AmountForm years={years} defaultYear={years.includes(current) ? current : years[0]} membership={membership} homeCurrency={loadExchange().homeCurrency} />
      </div>
    </>
  );
  });
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import { InfoTip } from "@/components/info-tip";
import { TicketForm } from "@/components/ticket-forms";
import { can } from "@/src/server/authorize";
import { loadInquiryCategories } from "@/src/server/config";
import { getLocale } from "@/src/server/locale";
import { moduleEnabled } from "@/src/server/modules";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { messages } from "@/src/shared/messages";
import { requestMessages } from "@/src/shared/request-messages";

export default async function NewTicketPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    if (!can(actor, "ticket.create")) redirect("/tickets");
    const m = messages(locale);
    const categories = loadInquiryCategories().map((item) => ({ id: item.id, label: item.label[locale], example: item.example?.[locale] ?? "" }));
    return (
      <>
        <p className="eyebrow">
          <Link href="/tickets">{m.tickets}</Link>
        </p>
        <div className="heading-row">
          <h1>{requestMessages(locale).newTicket}</h1>
          {moduleEnabled("requests") ? <InfoTip text={m.ticketsLede} /> : null}
        </div>
        <div style={{ marginTop: 16 }}>
          <TicketForm categories={categories} />
        </div>
      </>
    );
  });
}

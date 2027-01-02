// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { redirect } from "next/navigation";
import { InfoTip } from "@/components/info-tip";
import { NewApplicationForm } from "@/components/new-application-form";
import { canCreate } from "@/src/server/applications";
import { can } from "@/src/server/authorize";
import { sql } from "@/src/server/db";
import { loadForm, loadWorkflow } from "@/src/server/config";
import { listEvents } from "@/src/server/events";
import { fiscalWindow, yearChoices } from "@/src/server/fiscal";
import { loadExchange } from "@/src/server/exchange";
import { projectChoices } from "@/src/server/permits";
import { getLocale } from "@/src/server/locale";
import { listManagers } from "@/src/server/managers";
import { moduleEnabled } from "@/src/server/modules";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { getSettings, policyFor } from "@/src/server/settings";
import { APP_TYPES, isEventType } from "@/src/shared/app-types";
import { localizeFormUi } from "@/src/shared/form-ui";
import { messages, typeLabel } from "@/src/shared/messages";
import { textOf } from "@/src/shared/text";

export default async function NewApplicationPage({ searchParams }: { searchParams: Promise<{ type?: string; eventId?: string }> }) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    if (!canCreate(actor)) redirect("/applications");
    const m = messages(locale);
    const { type, eventId } = await searchParams;
    const settings = await getSettings();
    const years = yearChoices(settings, "edit");
    const { current } = fiscalWindow(settings);
    const withEvents = moduleEnabled("events") && can(actor, "events.apply");
    const events = withEvents ? (await listEvents(actor)).filter((event) => event.status === "published" && years.includes(event.fiscalYear)) : [];
    const types = APP_TYPES.filter((value) => withEvents || !isEventType(value));
    const kinds = types.map((value) => {
      const workflow = loadWorkflow(value);
      return {
        type: value,
        label: textOf(workflow.label, locale, typeLabel(value, locale)),
        ui: localizeFormUi(loadForm(workflow.form).ui, locale, loadExchange().homeCurrency),
        managerRequired: policyFor(value, settings).managerRequired,
      };
    });
    return (
      <>
        <div className="heading-row">
          <h1>{m.newApplication}</h1>
          <InfoTip text={m.tipLicense} />
        </div>
        <div style={{ marginTop: 16 }}>
          <NewApplicationForm
            key={`${type}-${eventId}`}
            kinds={kinds}
            initialType={types.find((value) => value === type) ?? "contribution"}
            events={events.map(({ id, title, url, startsOn, fiscalYear }) => ({ id, title, url, startsOn: startsOn ?? "", fiscalYear }))}
            initialEventId={events.find((event) => event.id === eventId)?.id ?? ""}
            years={years}
            defaultYear={years.includes(current) ? current : years[years.length - 1]}
            managers={kinds.some((kind) => kind.managerRequired) ? await listManagers({ query: sql }, actor.id, "application.approve.manager") : []}
            managerId={actor.managerId}
            tools={{ projects: await projectChoices(actor) }}
          />
        </div>
      </>
    );
  });
}

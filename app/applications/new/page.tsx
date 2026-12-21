// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import { Callout } from "@/components/callout";
import { Icon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { NewApplicationForm } from "@/components/new-application-form";
import { canCreate } from "@/src/server/applications";
import { loadForm, loadWorkflow } from "@/src/server/config";
import { getEvent } from "@/src/server/events";
import { fiscalWindow, yearChoices } from "@/src/server/fiscal";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { getSettings, policyFor } from "@/src/server/settings";
import type { AppType } from "@/src/server/types";
import { localizeFormUi } from "@/src/shared/form-ui";
import { messages, routeText, typeLabel } from "@/src/shared/messages";
import { textOf } from "@/src/shared/text";

export default async function NewApplicationPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; eventId?: string }>;
}) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  if (!canCreate(actor)) redirect("/applications");
  const m = messages(locale);
  const { type, eventId } = await searchParams;
  if (type === "event_attendance" || type === "event_talk" || type === "sponsorship") {
    if (!eventId) redirect("/events");
    const event = await getEvent(actor, eventId);
    if (event.status !== "published") redirect(`/events/${event.id}`);
    return <FormFor type={type} event={event} />;
  }
  if (type !== "contribution" && type !== "publication") {
    return (
      <>
        <h1>{m.newApplication}</h1>
        <div className="choices" style={{ marginTop: 16 }}>
          <Link className="choice" href="/applications/new?type=contribution">
            <Icon name="contribute" />
            <strong>{m.typeContribution}</strong>
          </Link>
          <Link className="choice" href="/applications/new?type=publication">
            <Icon name="publish" />
            <strong>{m.typePublication}</strong>
          </Link>
        </div>
      </>
    );
  }
  return <FormFor type={type} />;
  });
}

async function FormFor({
  type,
  event,
}: {
  type: AppType;
  event?: { id: string; title: string; url: string; startsOn: string; fiscalYear: number };
}) {
  const locale = await getLocale();
  const m = messages(locale);
  const workflow = loadWorkflow(type);
  const form = loadForm(workflow.form);
  const settings = await getSettings();
  const years = event ? [event.fiscalYear] : yearChoices(settings, "edit");
  const current = event?.fiscalYear ?? fiscalWindow(settings).current;
  const initial = event
    ? {
        title: event.title,
        eventName: event.title,
        eventUrl: event.url,
        startsOn: event.startsOn,
        talkTitle: event.title,
      }
    : undefined;
  return (
    <>
      <p className="eyebrow">
        {event ? <Link href={`/events/${event.id}`}>{m.events}</Link> : <Link href="/applications/new">{m.chooseKind}</Link>}
      </p>
      <div className="heading-row">
        <h1>{textOf(workflow.label, locale, typeLabel(type, locale))}</h1>
        {type === "publication" || type === "contribution" ? <InfoTip text={m.tipLicense} /> : null}
      </div>
      {type === "publication" ? (
        <Callout icon="shield" title={m.criticalChecks}>
          {m.confidentialCheck} · {m.copyrightCheck} · {m.patentCheck}
        </Callout>
      ) : null}
      {type === "contribution" ? (
        <Callout icon="shield" title={m.criticalChecks}>
          {m.confidentialCheck} · {m.claDco}
        </Callout>
      ) : null}
      <div style={{ marginTop: 16 }}>
        <NewApplicationForm
          type={type}
          ui={localizeFormUi(form.ui, locale)}
          years={years}
          defaultYear={years.includes(current) ? current : years[years.length - 1]}
          route={routeText(policyFor(type, settings), locale)}
          eventId={event?.id}
          initial={initial}
        />
      </div>
    </>
  );
}

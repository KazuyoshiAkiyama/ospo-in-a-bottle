import Link from "next/link";
import { redirect } from "next/navigation";
import { NewApplicationForm } from "@/components/new-application-form";
import { canCreate } from "@/src/server/applications";
import { loadForm, loadWorkflow } from "@/src/server/config";
import { getEvent } from "@/src/server/events";
import { fiscalWindow, yearChoices } from "@/src/server/fiscal";
import { requireActor } from "@/src/server/page-actor";
import { getSettings, policyFor } from "@/src/server/settings";
import type { AppType } from "@/src/server/types";
import { routeSummary } from "@/src/server/workflow";
import { TYPE_LABEL } from "@/src/shared/labels";

export default async function NewApplicationPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; eventId?: string }>;
}) {
  const actor = await requireActor();
  if (!canCreate(actor)) redirect("/applications");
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
        <h1>新しい申請</h1>
        <div className="choices" style={{ marginTop: 16 }}>
          <Link className="choice" href="/applications/new?type=contribution">
            <strong>貢献申請</strong>
            <span className="muted">既存のOSSへコードや文書を出す</span>
          </Link>
          <Link className="choice" href="/applications/new?type=publication">
            <strong>公開申請</strong>
            <span className="muted">社内のコードを公開する</span>
          </Link>
        </div>
      </>
    );
  }
  return <FormFor type={type} />;
}

async function FormFor({
  type,
  event,
}: {
  type: AppType;
  event?: { id: string; title: string; url: string; startsOn: string; fiscalYear: number };
}) {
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
        {event ? <Link href={`/events/${event.id}`}>イベント</Link> : <Link href="/applications/new">申請の種類</Link>}
      </p>
      <h1>{TYPE_LABEL[type]}</h1>
      <div style={{ marginTop: 16 }}>
        <NewApplicationForm
          type={type}
          ui={form.ui}
          years={years}
          defaultYear={years.includes(current) ? current : years[years.length - 1]}
          route={routeSummary(policyFor(type, settings))}
          eventId={event?.id}
          initial={initial}
        />
      </div>
    </>
  );
}

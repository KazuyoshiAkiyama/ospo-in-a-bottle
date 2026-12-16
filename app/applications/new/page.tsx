import Link from "next/link";
import { redirect } from "next/navigation";
import { NewApplicationForm } from "@/components/new-application-form";
import { canCreate } from "@/src/server/applications";
import { loadForm, loadWorkflow } from "@/src/server/config";
import { fiscalWindow, yearChoices } from "@/src/server/fiscal";
import { requireActor } from "@/src/server/page-actor";
import { getSettings, policyFor } from "@/src/server/settings";
import type { AppType } from "@/src/server/types";
import { routeSummary } from "@/src/server/workflow";
import { TYPE_LABEL } from "@/src/shared/labels";

export default async function NewApplicationPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const actor = await requireActor();
  if (!canCreate(actor)) redirect("/applications");
  const { type } = await searchParams;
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

async function FormFor({ type }: { type: AppType }) {
  const workflow = loadWorkflow(type);
  const form = loadForm(workflow.form);
  const settings = await getSettings();
  const years = yearChoices(settings, "edit");
  const current = fiscalWindow(settings).current;
  return (
    <>
      <p className="eyebrow">
        <Link href="/applications/new">申請の種類</Link>
      </p>
      <h1>{TYPE_LABEL[type]}</h1>
      <div style={{ marginTop: 16 }}>
        <NewApplicationForm
          type={type}
          ui={form.ui}
          years={years}
          defaultYear={years.includes(current) ? current : years[years.length - 1]}
          route={routeSummary(policyFor(type, settings))}
        />
      </div>
    </>
  );
}

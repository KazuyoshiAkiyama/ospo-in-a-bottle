import Link from "next/link";
import { AmountForm } from "@/components/amount-form";
import { canWriteAmounts } from "@/src/server/amounts";
import { fiscalWindow, yearChoices } from "@/src/server/fiscal";
import { requireActor } from "@/src/server/page-actor";
import { getSettings } from "@/src/server/settings";

export default async function NewAmountPage() {
  const actor = await requireActor();
  if (!canWriteAmounts(actor)) {
    return (
      <>
        <h1>金額の手入力</h1>
        <p>登録できるのは OSPO と管理者です。</p>
      </>
    );
  }
  const settings = await getSettings();
  const years = yearChoices(settings, "edit");
  const current = fiscalWindow(settings).current;
  return (
    <>
      <p className="eyebrow">
        <Link href="/amounts">金額</Link>
      </p>
      <h1>手入力</h1>
      <div style={{ maxWidth: 640, marginTop: 16 }}>
        <AmountForm years={years} defaultYear={years.includes(current) ? current : years[0]} />
      </div>
    </>
  );
}

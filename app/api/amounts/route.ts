import { createManualAmount } from "@/src/server/amounts";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as {
      fiscalYear?: number;
      category?: string;
      title?: string;
      counterparty?: string;
      amountJpy?: number;
      occurredOn?: string;
      referenceNo?: string;
      note?: string;
    } | null;
    const created = await createManualAmount(actor, {
      fiscalYear: Number(body?.fiscalYear),
      category: String(body?.category ?? ""),
      title: String(body?.title ?? ""),
      counterparty: body?.counterparty,
      amountJpy: Number(body?.amountJpy),
      occurredOn: String(body?.occurredOn ?? ""),
      referenceNo: body?.referenceNo,
      note: body?.note,
    });
    return json(created);
  });
}

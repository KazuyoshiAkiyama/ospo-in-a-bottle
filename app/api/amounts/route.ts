// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { canWriteAmounts, createManualAmount } from "@/src/server/amounts";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    if (!canWriteAmounts(actor)) throw new AppError("金額を登録する権限がありません", 403, "forbidden");
    const body = (await request.json().catch(() => null)) as {
      fiscalYear?: number;
      category?: string;
      title?: string;
      counterparty?: string;
      amount?: number;
      currency?: string;
      manualRate?: { rate?: number; basis?: string };
      occurredOn?: string;
      referenceNo?: string;
      note?: string;
      applicationId?: string;
    } | null;
    const created = await createManualAmount(actor, {
      fiscalYear: Number(body?.fiscalYear),
      category: String(body?.category ?? ""),
      title: String(body?.title ?? ""),
      counterparty: body?.counterparty,
      amount: Number(body?.amount),
      currency: body?.currency,
      manualRate: body?.manualRate ? { rate: Number(body.manualRate.rate), basis: String(body.manualRate.basis ?? "") } : undefined,
      occurredOn: String(body?.occurredOn ?? ""),
      referenceNo: body?.referenceNo,
      note: body?.note,
      applicationId: body?.applicationId,
    });
    return json(created);
  });
}

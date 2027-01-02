// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { canWriteAmounts } from "@/src/server/amounts";
import { AppError } from "@/src/server/errors";
import { fetchRate } from "@/src/server/exchange";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    if (!canWriteAmounts(actor)) throw new AppError("金額を登録する権限がありません", 403, "forbidden");
    const body = (await request.json().catch(() => null)) as { currency?: unknown; date?: unknown } | null;
    return json(await fetchRate(String(body?.currency ?? ""), String(body?.date ?? "")));
  });
}

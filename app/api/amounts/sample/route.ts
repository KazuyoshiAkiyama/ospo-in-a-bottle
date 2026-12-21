// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { readFile } from "node:fs/promises";
import path from "node:path";
import { canViewAmounts } from "@/src/server/amounts";
import { AppError } from "@/src/server/errors";
import { withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => {
    if (!canViewAmounts(actor)) throw new AppError("金額を見る権限がありません", 403, "forbidden");
    const kind = new URL(request.url).searchParams.get("kind");
    const name = kind === "errors" ? "sponsor-amounts-errors.csv" : "sponsor-amounts.csv";
    const bytes = await readFile(path.join(process.cwd(), "samples", name));
    return new Response(bytes, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${name}"`,
        "cache-control": "private, no-store",
      },
    });
  });
}

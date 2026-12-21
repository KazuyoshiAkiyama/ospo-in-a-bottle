// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { requestYearlyArchive } from "@/src/server/archive";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as { fiscalYear?: number } | null;
    const stored = await requestYearlyArchive({ actor, fiscalYear: Number(body?.fiscalYear) });
    return json(stored);
  });
}

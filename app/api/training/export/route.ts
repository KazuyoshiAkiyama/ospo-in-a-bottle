// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { download, withActor } from "@/src/server/http";
import { exportTrainingRoster } from "@/src/server/training";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => {
    const url = new URL(request.url);
    const csv = await exportTrainingRoster(actor, {
      course: url.searchParams.get("course") ?? "",
      q: url.searchParams.get("q") ?? "",
      status: url.searchParams.get("status") ?? "",
      department: url.searchParams.get("department") ?? "",
    });
    return download(Buffer.from(csv, "utf8"), "text/csv; charset=utf-8", "training.csv");
  });
}

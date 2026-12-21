// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { assertCanExport, loadExportRecords, renderExport, type ExportFilters } from "@/src/server/export";
import { download, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function filtersFrom(url: URL): ExportFilters {
  const fiscalYear = Number(url.searchParams.get("fiscalYear"));
  return {
    status: url.searchParams.get("status") ?? undefined,
    type: url.searchParams.get("type") ?? undefined,
    applicantId: url.searchParams.get("applicant") ?? undefined,
    fiscalYear: Number.isInteger(fiscalYear) ? fiscalYear : undefined,
    q: url.searchParams.get("q") ?? undefined,
  };
}

export async function GET(request: Request) {
  return withActor(request, async (actor) => {
    assertCanExport(actor);
    const url = new URL(request.url);
    const format = url.searchParams.get("format") ?? "";
    const records = await loadExportRecords(filtersFrom(url), format === "docx");
    const file = await renderExport(records, format);
    return download(file.body, file.contentType, file.filename);
  });
}

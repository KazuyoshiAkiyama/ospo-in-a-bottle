// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { assertCanExport, loadExportRecords, renderExport } from "@/src/server/export";
import { AppError } from "@/src/server/errors";
import { download, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return withActor(request, async (actor) => {
    assertCanExport(actor);
    const { id } = await context.params;
    const format = new URL(request.url).searchParams.get("format") ?? "docx";
    const records = await loadExportRecords({ id }, true);
    if (records.length === 0) throw new AppError("申請が見つかりません", 404, "not_found");
    const file = await renderExport(records, format);
    const filename = format === "docx" ? "application.docx" : file.filename.replace("applications", "application");
    return download(file.body, file.contentType, filename);
  });
}

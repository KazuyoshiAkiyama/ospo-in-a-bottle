// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { importTrainingCsv } from "@/src/server/training";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("ファイルを選んでください", 400, "file_missing");
    const bytes = new Uint8Array(await file.arrayBuffer());
    return json(await importTrainingCsv({ actor, bytes, courseId: String(form.get("course") ?? "") }));
  });
}

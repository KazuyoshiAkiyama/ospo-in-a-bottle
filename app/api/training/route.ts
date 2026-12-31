// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { revokeRecord } from "@/src/server/training-courses";
import { listTraining, recordTraining, updateTraining } from "@/src/server/training";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => json(await listTraining(actor)));
}

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as {
      id?: string;
      revokeReason?: string;
      userIds?: string[];
      courseId?: string;
      completedOn?: string;
      note?: string;
    } | null;
    if (body?.id && body.revokeReason !== undefined) return json(await revokeRecord(actor, body.id, String(body.revokeReason)));
    if (!body?.completedOn) throw new AppError("受講日を入力してください", 400, "validation");
    if (body.id) {
      await updateTraining({ actor, id: body.id, completedOn: body.completedOn, note: body.note });
      return json({ ok: true });
    }
    return json(await recordTraining({ actor, userIds: body.userIds ?? [], courseId: body.courseId, completedOn: body.completedOn, note: body.note }));
  });
}

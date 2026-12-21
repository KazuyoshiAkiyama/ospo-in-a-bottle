// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { convertContributionNote, recordContributionNote } from "@/src/server/prereview";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as { action?: string; lockVersion?: number } | null;
    const lockVersion = Number(body?.lockVersion);
    if (body?.action === "record") return json(await recordContributionNote({ actor, noteId: id, lockVersion }));
    if (body?.action === "convert") return json(await convertContributionNote({ actor, noteId: id, lockVersion }));
    throw new AppError("操作が不正です", 400, "validation");
  });
}

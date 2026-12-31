// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { saveApplication } from "@/src/server/applications";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as {
      fiscalYear?: number;
      data?: unknown;
      lockVersion?: number;
      managerId?: string | null;
    } | null;
    const saved = await saveApplication({
      actor,
      applicationId: id,
      fiscalYear: Number(body?.fiscalYear),
      data: body?.data,
      lockVersion: Number(body?.lockVersion),
      managerId: body?.managerId,
    });
    return json(saved);
  });
}

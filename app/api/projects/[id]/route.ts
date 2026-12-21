// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { decideProjectTier, excludeProject, markProjectForRereview, type ProjectTier } from "@/src/server/prereview";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TIERS = new Set(["preapproved", "conditional", "individual", "prohibited"]);

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      tier?: string;
      conditions?: string;
      prohibitionReason?: string;
      reason?: string;
    } | null;
    if (body?.action === "decide") {
      if (!body.tier || !TIERS.has(body.tier)) throw new AppError("ティアが不正です", 400, "validation");
      return json(
        await decideProjectTier({
          actor,
          projectId: id,
          tier: body.tier as ProjectTier,
          conditions: body.conditions,
          prohibitionReason: body.prohibitionReason,
        }),
      );
    }
    if (body?.action === "rereview") {
      return json(await markProjectForRereview({ actor, projectId: id, reason: body.reason ?? "" }));
    }
    if (body?.action === "exclude") return json(await excludeProject({ actor, projectId: id }));
    throw new AppError("操作が不正です", 400, "validation");
  });
}

import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { renewQualification, transitionQualification } from "@/src/server/prereview";
import type { WorkflowAction } from "@/src/server/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ACTIONS = new Set(["submit", "approve", "send_back", "reject"]);

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as { action?: string; comment?: string; lockVersion?: number } | null;
    if (body?.action === "renew") return json(await renewQualification({ actor, qualificationId: id }));
    if (!body?.action || !ACTIONS.has(body.action)) throw new AppError("操作が不正です", 400, "validation");
    return json(
      await transitionQualification({
        actor,
        qualificationId: id,
        action: body.action as WorkflowAction,
        comment: body.comment,
        lockVersion: Number(body.lockVersion),
      }),
    );
  });
}

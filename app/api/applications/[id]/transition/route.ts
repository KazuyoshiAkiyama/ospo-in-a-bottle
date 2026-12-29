// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { transitionApplication } from "@/src/server/applications";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { WORKFLOW_ACTIONS, type WorkflowAction } from "@/src/shared/workflow-actions";

const ACTIONS = new Set<string>(WORKFLOW_ACTIONS);

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      comment?: string;
      lockVersion?: number;
    } | null;
    if (!body?.action || !ACTIONS.has(body.action)) throw new AppError("操作が不正です", 400, "validation");
    const result = await transitionApplication({
      actor,
      applicationId: id,
      action: body.action as WorkflowAction,
      comment: body.comment ?? "",
      lockVersion: Number(body.lockVersion),
    });
    return json(result);
  });
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { renewQualification, transitionQualification } from "@/src/server/prereview";
import { updateQualificationProfile } from "@/src/server/qualification-profile";
import type { WorkflowAction } from "@/src/server/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ACTIONS = new Set(["submit", "approve", "send_back", "reject"]);

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      comment?: string;
      lockVersion?: number;
      scopes?: unknown;
      accounts?: unknown;
      reviewNotes?: string;
      managerId?: string | null;
    } | null;
    if (body?.action === "renew") return json(await renewQualification({ actor, qualificationId: id, managerId: body.managerId }));
    if (body?.action === "update") {
      return json(
        await updateQualificationProfile({
          actor,
          qualificationId: id,
          scopes: body.scopes,
          accounts: body.accounts,
          reviewNotes: body.reviewNotes,
          managerId: body.managerId,
          lockVersion: Number(body.lockVersion),
        }),
      );
    }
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

import { appendAudit } from "@/src/server/audit";
import { withTransaction } from "@/src/server/db";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { getSettings, updateSettings } from "@/src/server/settings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request: Request) {
  return withActor(request, async (actor) => {
    if (!actor.roles.includes("admin")) throw new AppError("設定を変えられるのは管理者です", 403, "forbidden");
    const body = (await request.json().catch(() => null)) as {
      retentionYears?: number;
      fiscalYearStartMonth?: number;
      requireManagerApproval?: boolean;
      requireLegalForPublication?: boolean;
      contributionSimpleRoute?: boolean;
      demoMode?: boolean;
    } | null;
    const before = await getSettings();
    const saved = await updateSettings({
      retentionYears: Number(body?.retentionYears),
      fiscalYearStartMonth: Number(body?.fiscalYearStartMonth),
      requireManagerApproval: body?.requireManagerApproval === true,
      requireLegalForPublication: body?.requireLegalForPublication === true,
      contributionSimpleRoute: body?.contributionSimpleRoute === true,
      demoMode: body?.demoMode === true,
    });
    await withTransaction((tx) =>
      appendAudit(tx, {
        entityType: "settings",
        entityId: null,
        actorUserId: actor.id,
        viewerSub: actor.viewerSub,
        action: "settings",
        payload: { before, after: saved },
      }),
    );
    return json(saved);
  });
}

import { appendAudit } from "@/src/server/audit";
import { educationFrom } from "@/src/server/config";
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
      education?: {
        requiredContributionFirst?: boolean;
        requiredPublication?: boolean;
        requiredRenewal?: boolean;
        courseId?: string;
        validityMonths?: number;
        guideUrl?: string;
      };
    } | null;
    const before = await getSettings();
    const saved = await updateSettings({
      retentionYears: Number(body?.retentionYears),
      fiscalYearStartMonth: Number(body?.fiscalYearStartMonth),
      requireManagerApproval: body?.requireManagerApproval === true,
      requireLegalForPublication: body?.requireLegalForPublication === true,
      contributionSimpleRoute: body?.contributionSimpleRoute === true,
      demoMode: body?.demoMode === true,
      education: body?.education
        ? educationFrom({
            requiredContributionFirst: body.education.requiredContributionFirst === true,
            requiredPublication: body.education.requiredPublication === true,
            requiredRenewal: body.education.requiredRenewal === true,
            courseId: body.education.courseId ?? before.education.courseId,
            validityMonths: Number(body.education.validityMonths ?? before.education.validityMonths),
            guideUrl: body.education.guideUrl ?? "",
          })
        : before.education,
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

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { appendAudit } from "@/src/server/audit";
import { requireCapability } from "@/src/server/authorize";
import { educationFrom, eventsFrom, prereviewFrom } from "@/src/server/config";
import { withTransaction } from "@/src/server/db";
import { json, withActor } from "@/src/server/http";
import { getSettings, updateSettings } from "@/src/server/settings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request: Request) {
  return withActor(request, async (actor) => {
    requireCapability(actor, "settings.manage", "設定を変更する権限がありません");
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
        requiredQualification?: boolean;
        courseId?: string;
        validityMonths?: number;
        guideUrl?: string;
      };
      prereview?: {
        projectValidityMonths?: number;
        qualificationValidityMonths?: number;
        qualificationManagerConsent?: boolean;
        fastRouteEnabled?: boolean;
        spotCheckRate?: number;
      };
      events?: {
        managerApproval?: boolean;
        legalDefault?: boolean;
        requireLegalForSponsorship?: boolean;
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
            requiredQualification: body.education.requiredQualification ?? before.education.requiredQualification,
            courseId: body.education.courseId ?? before.education.courseId,
            validityMonths: Number(body.education.validityMonths ?? before.education.validityMonths),
            guideUrl: body.education.guideUrl ?? "",
          })
        : before.education,
      prereview: body?.prereview
        ? prereviewFrom({
            projectValidityMonths: Number(body.prereview.projectValidityMonths ?? before.prereview.projectValidityMonths),
            qualificationValidityMonths: Number(body.prereview.qualificationValidityMonths ?? before.prereview.qualificationValidityMonths),
            qualificationManagerConsent: body.prereview.qualificationManagerConsent === true,
            fastRouteEnabled: body.prereview.fastRouteEnabled === true,
            spotCheckRate: body.prereview.spotCheckRate === undefined ? before.prereview.spotCheckRate : Number(body.prereview.spotCheckRate),
          })
        : before.prereview,
      events: body?.events
        ? eventsFrom({
            managerApproval: body.events.managerApproval === true,
            legalDefault: body.events.legalDefault === true,
            requireLegalForSponsorship: body.events.requireLegalForSponsorship === true,
          })
        : before.events,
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

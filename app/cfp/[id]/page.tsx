// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { notFound } from "next/navigation";
import { ServerCfpWorkspace, type CfpModel } from "@/components/cfp-workspace";
import { getCfpDraft, listShareCandidates } from "@/src/server/cfp";
import { qualifiedUserIds } from "@/src/server/prereview";
import { AppError } from "@/src/server/errors";
import { moduleEnabled } from "@/src/server/modules";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { tokyoToday } from "@/src/server/training";

export const dynamic = "force-dynamic";

export default async function CfpDraftPage({ params }: { params: Promise<{ id: string }> }) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    if (!moduleEnabled("cfp")) notFound();
    const actor = await requireActor();
    const { id } = await params;
    const draft = await getCfpDraft(actor, id).catch((error: unknown) => {
      if (error instanceof AppError && error.status === 404) return null;
      throw error;
    });
    if (!draft) notFound();
    const model: CfpModel = {
      ...draft,
      qualified: [...(await qualifiedUserIds())],
      eventHref: `/events/${draft.eventId}`,
      applicationHref: draft.applicationId ? `/applications/${draft.applicationId}` : null,
    };
    const candidates = draft.canEdit ? await listShareCandidates(actor) : [];
    return <ServerCfpWorkspace model={model} candidates={candidates} today={tokyoToday()} />;
  });
}

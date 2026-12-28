// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { ServerCommunityThread } from "@/components/community-server";
import { getCommunityThread, isCommunityModerator } from "@/src/server/community";
import { requireFeature } from "@/src/server/features";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";

export const dynamic = "force-dynamic";

export default async function CommunityThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    requireFeature("community");
    const actor = await requireActor();
    const { id } = await params;
    const thread = await getCommunityThread(actor, id);
    return <ServerCommunityThread viewer={{ id: actor.id, moderator: isCommunityModerator(actor) }} initial={thread} />;
  });
}

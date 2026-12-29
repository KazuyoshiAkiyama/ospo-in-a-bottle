// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { ServerCommunityThread } from "@/components/community-server";
import { getCommunityThread } from "@/src/server/community";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { communityAccess } from "@/src/shared/community-access";

export const dynamic = "force-dynamic";

export default async function CommunityThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const { id } = await params;
    const thread = await getCommunityThread(actor, id);
    return <ServerCommunityThread access={communityAccess(actor.capabilities)} initial={thread} />;
  });
}

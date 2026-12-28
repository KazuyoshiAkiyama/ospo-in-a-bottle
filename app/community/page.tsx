// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { ServerCommunityTimeline } from "@/components/community-server";
import { isCommunityModerator, listCommunityTimeline } from "@/src/server/community";
import { requireFeature } from "@/src/server/features";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";

export const dynamic = "force-dynamic";

export default async function CommunityPage({ searchParams }: { searchParams: Promise<{ tag?: string; q?: string; page?: string }> }) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    requireFeature("community");
    const actor = await requireActor();
    const params = await searchParams;
    const query = { tag: params.tag, q: params.q, page: Number(params.page ?? 1) || 1 };
    const timeline = await listCommunityTimeline(actor, query);
    return <ServerCommunityTimeline viewer={{ id: actor.id, moderator: isCommunityModerator(actor) }} initial={timeline} query={query} />;
  });
}

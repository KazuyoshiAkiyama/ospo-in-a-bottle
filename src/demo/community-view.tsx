"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useMemo, useRef } from "react";
import { CommunityTimelineView as Timeline, CommunityThreadView as Thread, type CommunityBackend } from "@/components/community-board";
import { GlyphIcon } from "@/components/community-glyphs";
import type { CommunityThread, CommunityTimeline } from "@/src/server/community";
import {
  demoCommunityUnread,
  demoCreatePost,
  demoDelete,
  demoEdit,
  demoGetThread,
  demoListCommunity,
  demoModerate,
  demoMute,
  demoReact,
  demoReply,
  demoReport,
  type DemoCommunityState,
} from "./community";
import { useDemo } from "./store";

export { GlyphIcon };

function query(q: { tag?: string; q?: string; page?: number }): string {
  const params = new URLSearchParams();
  if (q.tag) params.set("tag", q.tag);
  if (q.q) params.set("q", q.q);
  if (q.page && q.page > 1) params.set("page", String(q.page));
  const text = params.toString();
  return text ? "?" + text : "";
}

function useDemoBackend(): { backend: CommunityBackend; community: DemoCommunityState; users: ReturnType<typeof useDemo>["state"]["users"]; actor: ReturnType<typeof useDemo>["actor"] } {
  const demo = useDemo();
  const latest = useRef(demo);
  latest.current = demo;
  const backend = useMemo<CommunityBackend>(() => {
    const run = <T,>(fn: (c: DemoCommunityState) => { state: DemoCommunityState; result: T }): T => {
      let result!: T;
      latest.current.updateCommunity((c) => {
        const out = fn(c);
        result = out.result;
        return out.state;
      });
      return result;
    };
    const current = () => latest.current;
    return {
      get viewer() {
        const { actor } = current();
        return { id: actor.id, moderator: actor.roles.includes("ospo") || actor.roles.includes("admin") };
      },
      threadHref: (id) => "/community/thread?id=" + encodeURIComponent(id),
      timelineHref: (q) => "/community" + query(q),
      list: async (q) => {
        const d = current();
        return demoListCommunity(d.community, d.state.users, d.actor, q) as unknown as CommunityTimeline;
      },
      thread: async (id) => {
        let thread: unknown;
        current().updateCommunity((c) => {
          const d = current();
          const out = demoGetThread(c, d.state.users, d.actor, id, true);
          thread = out.thread;
          return out.state;
        });
        return thread as CommunityThread;
      },
      create: async (body, tags) => run((c) => {
        const d = current();
        const out = demoCreatePost(c, d.state.users, d.actor, body, tags);
        return { state: out.state, result: { threadId: out.threadId } };
      }),
      reply: async (threadId, body, replyToId) =>
        run((c) => {
          const d = current();
          const out = demoReply(c, d.state.users, d.actor, threadId, body, replyToId);
          return { state: out.state, result: out.id };
        }),
      edit: async (postId, body, tags) =>
        run((c) => {
          const d = current();
          return { state: demoEdit(c, d.state.users, d.actor, postId, body, tags), result: null };
        }),
      remove: async (postId) => run((c) => ({ state: demoDelete(c, current().actor, postId), result: null })),
      react: async (postId, kind) => run((c) => ({ state: demoReact(c, current().actor, postId, kind), result: null })),
      mute: async (threadId, muted) => run((c) => ({ state: demoMute(c, current().actor, threadId, muted), result: null })),
      moderate: async (postId, action) => run((c) => ({ state: demoModerate(c, current().actor, postId, action), result: null })),
      report: async (postId, reason) =>
        run((c) => {
          const d = current();
          return { state: demoReport(c, d.state.users, d.actor, postId, reason), result: null };
        }),
    };
  }, []);
  return { backend, community: demo.community, users: demo.state.users, actor: demo.actor };
}

export function DemoCommunityTimeline() {
  const params = useSearchParams();
  const { backend, community, users, actor } = useDemoBackend();
  const q = { tag: params.get("tag") ?? undefined, q: params.get("q") ?? undefined, page: Number(params.get("page") ?? 1) || 1 };
  const initial = demoListCommunity(community, users, actor, q) as unknown as CommunityTimeline;
  return <Timeline backend={backend} initial={initial} query={q} />;
}

export function DemoCommunityThread() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const { backend, community, users, actor } = useDemoBackend();
  const loaded = useMemo(() => {
    try {
      return demoGetThread(community, users, actor, id, false).thread as unknown as CommunityThread;
    } catch {
      return null;
    }
    // Load once per id and actor; later updates come from the view itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, actor.id]);
  const { updateCommunity: update, locale } = useDemo();
  const actorId = actor.id;
  useEffect(() => {
    if (!loaded) return;
    update((c) => demoGetThread(c, users, actor, id, true).state);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, actorId]);
  if (!loaded) return <p className="muted">{locale === "ja" ? "見つかりません" : "Not found"}</p>;
  return <Thread key={id + actor.id} backend={backend} initial={loaded} />;
}

export function DemoCommunityHomeCard() {
  const { community, actor, locale } = useDemo();
  const unread = demoCommunityUnread(community, actor);
  return (
    <Link className="card cm-home" href="/community">
      <GlyphIcon name="chat" />
      <strong>{locale === "ja" ? "コミュニティ" : "Community"}</strong>
      {unread > 0 ? <span className="count">{unread}</span> : null}
      <span aria-hidden="true">›</span>
    </Link>
  );
}

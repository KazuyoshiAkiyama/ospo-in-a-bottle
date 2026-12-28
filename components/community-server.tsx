"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { useMemo } from "react";
import { CommunityThreadView, CommunityTimelineView, type CommunityBackend } from "@/components/community-board";
import type { CommunityThread, CommunityTimeline } from "@/src/server/community";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "");
  return payload;
}

function timelineQuery(query: { tag?: string; q?: string; page?: number }): string {
  const params = new URLSearchParams();
  if (query.tag) params.set("tag", query.tag);
  if (query.q) params.set("q", query.q);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  const text = params.toString();
  return text ? "?" + text : "";
}

export function useServerCommunityBackend(viewer: { id: string; moderator: boolean }): CommunityBackend {
  return useMemo<CommunityBackend>(
    () => ({
      viewer,
      threadHref: (id) => "/community/" + id,
      timelineHref: (query) => "/community" + timelineQuery(query),
      list: (query) => call<CommunityTimeline>("/api/community" + timelineQuery(query)),
      thread: (id, peek) => call<CommunityThread>("/api/community/threads/" + encodeURIComponent(id) + (peek ? "?peek=1" : "")),
      create: (body, tags) => call("/api/community", { method: "POST", body: JSON.stringify({ body, tags }) }),
      reply: (threadId, body, replyToId) =>
        call("/api/community/threads/" + encodeURIComponent(threadId), { method: "POST", body: JSON.stringify({ body, replyToId }) }),
      edit: (postId, body, tags) => call("/api/community/posts/" + encodeURIComponent(postId), { method: "PATCH", body: JSON.stringify({ body, tags }) }),
      remove: (postId) => call("/api/community/posts/" + encodeURIComponent(postId), { method: "DELETE" }),
      react: (postId, kind) => call("/api/community/posts/" + encodeURIComponent(postId) + "/reactions", { method: "POST", body: JSON.stringify({ kind }) }),
      mute: (threadId, muted) =>
        call("/api/community/threads/" + encodeURIComponent(threadId), { method: "POST", body: JSON.stringify({ muted }) }),
      moderate: (postId, action) =>
        call("/api/community/posts/" + encodeURIComponent(postId) + "/moderate", { method: "POST", body: JSON.stringify({ action }) }),
      report: (postId, reason) =>
        call("/api/community/posts/" + encodeURIComponent(postId) + "/report", { method: "POST", body: JSON.stringify({ reason }) }),
    }),
    [viewer.id, viewer.moderator],
  );
}

export function ServerCommunityTimeline({
  viewer,
  initial,
  query,
}: {
  viewer: { id: string; moderator: boolean };
  initial: CommunityTimeline;
  query: { tag?: string; q?: string; page?: number };
}) {
  const backend = useServerCommunityBackend(viewer);
  return <CommunityTimelineView backend={backend} initial={initial} query={query} />;
}

export function ServerCommunityThread({ viewer, initial }: { viewer: { id: string; moderator: boolean }; initial: CommunityThread }) {
  const backend = useServerCommunityBackend(viewer);
  return <CommunityThreadView backend={backend} initial={initial} />;
}

"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { McpTokensPanel, type McpTokenItem } from "@/components/mcp-tokens-panel";
import type { Capability } from "@/src/shared/capabilities";
import { ALL_FEATURES } from "@/src/shared/features";
import { grantableAreas, MCP_READ } from "@/src/shared/mcp-capabilities";
import { useDemo } from "./store";

const DAY = 24 * 60 * 60 * 1000;

const FAKE_TOKEN = "ospo_mcp_DEMO-FAKE-TOKEN-NOT-VALID";

function fakeTokens(actorId: string, held: ReadonlySet<Capability>, now: number): McpTokenItem[] {
  return [
    {
      id: `${actorId}-demo-1`,
      name: "Laptop assistant",
      hint: "ospo_mcp_DEMO…",
      capabilities: MCP_READ.filter((id) => held.has(id)),
      expiresAt: new Date(now + 62 * DAY).toISOString(),
      lastUsedAt: new Date(now - 3 * 60 * 60 * 1000).toISOString(),
      revokedAt: null,
      createdAt: new Date(now - 28 * DAY).toISOString(),
      expired: false,
    },
    {
      id: `${actorId}-demo-2`,
      name: "Draft helper",
      hint: "ospo_mcp_FAKE…",
      capabilities: ["application.read.own", "application.create", "events.read", "cfp.write.own", "blog.write"],
      expiresAt: new Date(now + 12 * DAY).toISOString(),
      lastUsedAt: null,
      revokedAt: null,
      createdAt: new Date(now - 18 * DAY).toISOString(),
      expired: false,
    },
    {
      id: `${actorId}-demo-3`,
      name: "Old script",
      hint: "ospo_mcp_NOPE…",
      capabilities: MCP_READ.filter((id) => held.has(id)),
      expiresAt: new Date(now - 5 * DAY).toISOString(),
      lastUsedAt: new Date(now - 40 * DAY).toISOString(),
      revokedAt: new Date(now - 9 * DAY).toISOString(),
      createdAt: new Date(now - 95 * DAY).toISOString(),
      expired: true,
    },
  ];
}

export function DemoMcpSection() {
  const { actor } = useDemo();
  const now = Date.now();
  return (
    <McpTokensPanel
      key={actor.id}
      demo
      areas={actor.capabilities.has("mcp.token.create") ? grantableAreas(actor.capabilities, ALL_FEATURES) : []}
      canRevoke={actor.capabilities.has("mcp.token.revoke.own")}
      demoToken={FAKE_TOKEN}
      initialTokens={fakeTokens(actor.id, actor.capabilities, now)}
      baseUrl="https://portal.example.com"
      api={{
        create: async (input) => ({
          token: FAKE_TOKEN,
          record: {
            id: `${actor.id}-demo-${now}`,
            name: input.name,
            hint: "ospo_mcp_DEMO…",
            capabilities: input.capabilities,
            expiresAt: new Date(now + input.expiresInDays * DAY).toISOString(),
            lastUsedAt: null,
            revokedAt: null,
            createdAt: new Date(now).toISOString(),
            expired: false,
          },
        }),
        revoke: async (id) => ({
          ...fakeTokens(actor.id, actor.capabilities, now).find((item) => item.id === id)!,
          id,
          revokedAt: new Date(now).toISOString(),
        }),
      }}
    />
  );
}

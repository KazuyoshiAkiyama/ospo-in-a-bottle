"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import type { ComponentProps } from "react";
import { McpTokensPanel, type McpTokenItem } from "@/components/mcp-tokens-panel";

async function readJson(response: Response): Promise<Record<string, unknown>> {
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : "");
  return payload;
}

type Props = Omit<ComponentProps<typeof McpTokensPanel>, "api" | "demo" | "demoToken">;

export function McpAccountSection(props: Props) {
  return (
    <McpTokensPanel
      {...props}
      api={{
        create: async (input) => {
          const payload = await readJson(
            await fetch("/api/account/mcp-tokens", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(input),
            }),
          );
          return payload as { token: string; record: McpTokenItem };
        },
        revoke: async (id) => {
          const payload = await readJson(await fetch(`/api/account/mcp-tokens/${encodeURIComponent(id)}`, { method: "DELETE" }));
          return payload.token as McpTokenItem;
        },
      }}
    />
  );
}

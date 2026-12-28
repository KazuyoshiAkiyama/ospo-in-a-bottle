// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Actor } from "../types";
import type { McpScope } from "./tokens";

export type JsonSchema = {
  type: "object";
  properties?: Record<string, Record<string, unknown>>;
  required?: string[];
  additionalProperties?: boolean;
};

export type McpToolContext = {
  actor: Actor;
  scope: McpScope;
  tokenId: string;
};

export type McpToolResult = {
  /** Structured data returned as structuredContent and as JSON text. User-written text stays inside JSON strings. */
  data: unknown;
  /** Short English summary line placed before the JSON. Never include user-written text here. */
  summary?: string;
};

export type McpToolDefinition = {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  /** read tools need a read or write token; write tools need a write token and are audited. */
  access: "read" | "write";
  /** Feature flag key in config/plugins.yaml `features:`. Omit for core tools. */
  feature?: string;
  handler: (args: Record<string, unknown>, ctx: McpToolContext) => Promise<McpToolResult>;
};

export type McpToolProvider = {
  feature: string;
  tools: () => McpToolDefinition[] | Promise<McpToolDefinition[]>;
};

const providers: McpToolProvider[] = [];

/** Features register their own tools here. Registering the same feature twice replaces the earlier entry. */
export function registerMcpToolProvider(provider: McpToolProvider): void {
  const index = providers.findIndex((item) => item.feature === provider.feature);
  if (index >= 0) providers[index] = provider;
  else providers.push(provider);
}

export function registeredProviders(): readonly McpToolProvider[] {
  return providers;
}

export class McpToolError extends Error {
  readonly code: string;
  constructor(message: string, code = "error") {
    super(message);
    this.name = "McpToolError";
    this.code = code;
  }
}

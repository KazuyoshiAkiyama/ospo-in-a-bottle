// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Capability } from "../../shared/capabilities";
import type { FeatureKey } from "../../shared/features";
import type { Actor } from "../types";

export type JsonSchema = {
  type: "object";
  properties?: Record<string, Record<string, unknown>>;
  required?: string[];
  additionalProperties?: boolean;
};

export type McpToolContext = {
  /** The token owner. The capabilities are already cut down to those of the token. */
  actor: Actor;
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
  /** Write tools are audited and have a rate limit of their own. */
  access: "read" | "write";
  /** The tool is offered to a token that holds one of these. Empty: to every token. */
  needs: readonly Capability[];
  feature?: FeatureKey;
  handler: (args: Record<string, unknown>, ctx: McpToolContext) => Promise<McpToolResult>;
};

export class McpToolError extends Error {
  readonly code: string;
  constructor(message: string, code = "error") {
    super(message);
    this.name = "McpToolError";
    this.code = code;
  }
}

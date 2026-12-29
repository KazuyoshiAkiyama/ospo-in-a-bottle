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
  actor: Actor;
  tokenId: string;
};

export type McpToolResult = {
  data: unknown;
  summary?: string;
};

export type McpToolDefinition = {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  access: "read" | "write";
  needsAny: readonly Capability[];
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

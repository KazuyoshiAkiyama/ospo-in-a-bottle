// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";

export type FeatureKey = "blog" | "library" | "events" | "community" | "mcp";
export type FeatureFlags = Record<string, boolean>;

/**
 * Features that open a new way into the portal stay off unless config/plugins.yaml turns them on.
 * Every other feature is on unless its key is set to false.
 */
const DEFAULT_OFF = new Set<string>(["mcp"]);

function asBool(value: unknown): boolean | null {
  if (value === true || value === "true" || value === "on" || value === 1) return true;
  if (value === false || value === "false" || value === "off" || value === 0) return false;
  return null;
}

/**
 * Optional features switched in config/plugins.yaml under `features:`.
 * A missing map or a missing key means the default for that feature.
 */
export function readFeatureFlags(yamlText: string): FeatureFlags {
  const raw = (parse(yamlText) ?? {}) as { features?: unknown };
  const map = raw.features && typeof raw.features === "object" ? (raw.features as Record<string, unknown>) : {};
  const flags: FeatureFlags = {};
  for (const [key, value] of Object.entries(map)) {
    const parsed = asBool(value);
    if (parsed !== null) flags[key] = parsed;
  }
  return flags;
}

export function loadFeatureFlags(): FeatureFlags {
  try {
    return readFeatureFlags(readFileSync(path.join(process.cwd(), "config", "plugins.yaml"), "utf8"));
  } catch {
    return {};
  }
}

export function featureEnabled(key: FeatureKey | string, flags: FeatureFlags = loadFeatureFlags()): boolean {
  if (key in flags) return flags[key] === true;
  return !DEFAULT_OFF.has(key);
}

/** Test hook: OSPO_FEATURES="mcp=on,blog=off" overrides the file for one process. */
export function mcpEnabled(): boolean {
  const override = (process.env.OSPO_FEATURES ?? "").trim();
  if (override) {
    for (const part of override.split(",")) {
      const [key, value] = part.split("=").map((item) => item.trim());
      if (key === "mcp") return asBool(value) === true;
    }
  }
  return featureEnabled("mcp");
}

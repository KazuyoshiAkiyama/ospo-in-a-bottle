// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";

export type FeatureKey = "blog" | "library" | "events" | "community" | "mcp";
export type FeatureFlags = Record<string, boolean>;

/**
 * Optional features switched in config/plugins.yaml under `features:`.
 * A missing map or a missing key means the feature is enabled.
 */
export function readFeatureFlags(yamlText: string): FeatureFlags {
  const raw = (parse(yamlText) ?? {}) as { features?: unknown };
  const map = raw.features && typeof raw.features === "object" ? (raw.features as Record<string, unknown>) : {};
  const flags: FeatureFlags = {};
  for (const [key, value] of Object.entries(map)) {
    if (value === false || value === "false" || value === "off" || value === 0) flags[key] = false;
    else flags[key] = true;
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
  return flags[key] !== false;
}

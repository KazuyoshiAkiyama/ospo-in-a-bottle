// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";

export type FeatureKey = "cfp";

/**
 * Optional features switched in config/plugins.yaml under `features:`.
 * A missing map or a missing key means the feature is enabled.
 */
export function featureFlags(): Record<string, boolean> {
  let raw: unknown;
  try {
    raw = parse(readFileSync(path.join(process.cwd(), "config", "plugins.yaml"), "utf8"));
  } catch {
    return {};
  }
  const features = raw && typeof raw === "object" ? (raw as { features?: unknown }).features : undefined;
  if (!features || typeof features !== "object") return {};
  const out: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(features as Record<string, unknown>)) {
    if (typeof value === "boolean") out[key] = value;
    else if (typeof value === "string") out[key] = !["false", "off", "0", "no"].includes(value.trim().toLowerCase());
  }
  return out;
}

export function featureEnabled(key: FeatureKey): boolean {
  return featureFlags()[key] !== false;
}

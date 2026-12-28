// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { AppError } from "./errors";

/**
 * Optional features switched in config/plugins.yaml under `features:`.
 * A missing map or a missing key means the feature is enabled.
 */
export type FeatureKey = "community" | (string & {});

export function featuresFrom(raw: unknown): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  if (!raw || typeof raw !== "object") return result;
  const map = (raw as { features?: unknown }).features;
  if (!map || typeof map !== "object") return result;
  for (const [key, value] of Object.entries(map as Record<string, unknown>)) {
    if (value === false || value === "false" || value === 0 || value === "off") result[key] = false;
    else result[key] = true;
  }
  return result;
}

export function loadFeatures(): Record<string, boolean> {
  try {
    const text = readFileSync(path.join(process.cwd(), "config", "plugins.yaml"), "utf8");
    return featuresFrom(parse(text));
  } catch {
    return {};
  }
}

export function featureEnabled(key: FeatureKey): boolean {
  return loadFeatures()[key] !== false;
}

export function requireFeature(key: FeatureKey): void {
  if (!featureEnabled(key)) throw new AppError("見つかりません", 404, "not_found");
}

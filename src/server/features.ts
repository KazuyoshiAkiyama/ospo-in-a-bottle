// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { DEFAULT_FEATURES, FEATURE_KEYS, type FeatureFlags, type FeatureKey } from "../shared/features";
import { readMergedSettings } from "./config-files";
import { AppError } from "./errors";

function asBool(value: unknown): boolean | null {
  const text = String(value).trim().toLowerCase();
  if (["true", "on", "yes", "1"].includes(text)) return true;
  if (["false", "off", "no", "0"].includes(text)) return false;
  return null;
}

export function readFeatureFlags(file: { features?: Record<string, unknown> | null }): FeatureFlags {
  const flags = { ...DEFAULT_FEATURES };
  for (const key of FEATURE_KEYS) flags[key] = asBool(file.features?.[key]) ?? flags[key];
  return flags;
}

export function loadFeatureFlags(): FeatureFlags {
  const flags = readFeatureFlags(readMergedSettings("plugins.yaml"));
  if (process.env.NODE_ENV === "production") return flags;
  const overrides = new Map((process.env.OSPO_FEATURES ?? "").split(",").map((part) => part.split("=").map((item) => item.trim()) as [string, string]));
  for (const key of FEATURE_KEYS) flags[key] = asBool(overrides.get(key)) ?? flags[key];
  return flags;
}

export function featureEnabled(key: FeatureKey): boolean {
  return loadFeatureFlags()[key];
}

export function requireFeature(key: FeatureKey): void {
  if (!featureEnabled(key)) throw new AppError("見つかりません", 404, "not_found");
}

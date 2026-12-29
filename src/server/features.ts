// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { DEFAULT_FEATURES, FEATURE_KEYS, type FeatureFlags, type FeatureKey } from "../shared/features";
import { AppError } from "./errors";

function asBool(value: unknown): boolean | null {
  const text = String(value).trim().toLowerCase();
  if (["true", "on", "yes", "1"].includes(text)) return true;
  if (["false", "off", "no", "0"].includes(text)) return false;
  return null;
}

/** The switches under `features:` in config/plugins.yaml. A missing or invalid value gives the default. */
export function readFeatureFlags(yamlText: string): FeatureFlags {
  const file = parse(yamlText) as { features?: Record<string, unknown> | null } | null;
  const flags = { ...DEFAULT_FEATURES };
  for (const key of FEATURE_KEYS) flags[key] = asBool(file?.features?.[key]) ?? flags[key];
  return flags;
}

/** OSPO_FEATURES="mcp=on,blog=off" overrides the file in tests and development, never in production. */
export function loadFeatureFlags(): FeatureFlags {
  let flags: FeatureFlags;
  try {
    flags = readFeatureFlags(readFileSync(path.join(process.cwd(), "config", "plugins.yaml"), "utf8"));
  } catch {
    flags = { ...DEFAULT_FEATURES };
  }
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

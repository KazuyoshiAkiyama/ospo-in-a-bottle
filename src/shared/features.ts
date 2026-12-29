// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export const FEATURE_KEYS = ["blog", "library", "cfp", "community", "mcp"] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type FeatureFlags = Record<FeatureKey, boolean>;

export const ALL_FEATURES: Readonly<FeatureFlags> = { blog: true, library: true, cfp: true, community: true, mcp: true };

export const DEFAULT_FEATURES: Readonly<FeatureFlags> = { blog: true, library: true, cfp: true, community: true, mcp: false };

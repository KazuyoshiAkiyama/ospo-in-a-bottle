// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export const FEATURE_KEYS = ["blog", "library", "cfp", "community", "mcp"] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type FeatureFlags = Record<FeatureKey, boolean>;

/** The static demo shows every feature. */
export const ALL_FEATURES: Readonly<FeatureFlags> = { blog: true, library: true, cfp: true, community: true, mcp: true };

/** mcp opens a new way into the portal, so it stays off until config/plugins.yaml turns it on. */
export const DEFAULT_FEATURES: Readonly<FeatureFlags> = { blog: true, library: true, cfp: true, community: true, mcp: false };

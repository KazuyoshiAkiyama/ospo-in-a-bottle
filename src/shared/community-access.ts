// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Capability } from "./capabilities";

export type CommunityAccess = { post: boolean; react: boolean; report: boolean; moderate: boolean; readReports: boolean };

export function communityAccess(held: ReadonlySet<Capability>): CommunityAccess {
  return {
    post: held.has("community.post"),
    react: held.has("community.react"),
    report: held.has("community.report"),
    moderate: held.has("community.moderate"),
    readReports: held.has("community.reports.read"),
  };
}

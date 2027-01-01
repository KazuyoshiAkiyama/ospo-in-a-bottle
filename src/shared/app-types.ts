// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
const EVENT_TYPES = ["event_attendance", "event_talk", "sponsorship"] as const;
export const APP_TYPES = ["contribution", "publication", "project_registration", "blanket_contribution", "community_membership", ...EVENT_TYPES] as const;
export type AppType = (typeof APP_TYPES)[number];

export function isAppType(value: unknown): value is AppType {
  return (APP_TYPES as readonly unknown[]).includes(value);
}

export function isEventType(type: AppType): boolean {
  return (EVENT_TYPES as readonly string[]).includes(type);
}

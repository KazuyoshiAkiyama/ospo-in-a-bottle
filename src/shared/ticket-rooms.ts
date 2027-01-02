// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export const TICKET_ROOMS = ["recipients", "with_legal", "ospo_only"] as const;
export type TicketRoom = (typeof TICKET_ROOMS)[number];

export const TICKET_STATUSES = ["new", "in_progress", "answered", "converted", "closed"] as const;

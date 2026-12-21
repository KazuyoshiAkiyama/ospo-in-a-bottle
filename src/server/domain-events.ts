// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import type { Queryable } from "./db";

export async function recordDomainEvent(
  tx: Queryable,
  event: string,
  payload: Record<string, unknown>,
  eventId = randomUUID(),
): Promise<void> {
  await tx.query(
    `insert into domain_events (id, event, event_id, occurred_at, payload)
     values ($1, $2, $3, now(), $4::jsonb)`,
    [randomUUID(), event, eventId, JSON.stringify(payload)],
  );
}

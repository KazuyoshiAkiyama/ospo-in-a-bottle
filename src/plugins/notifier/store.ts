// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { sql } from "../../server/db";
import type { NotifyEvent } from "../types";

export async function saveNotification(event: NotifyEvent): Promise<void> {
  await sql(
    `insert into notifications (id, user_id, capability, title, body, href) values ($1, $2, $3, $4, $5, $6)`,
    [randomUUID(), event.userId ?? null, event.capability ?? null, event.title, event.body, event.href ?? null],
  );
}

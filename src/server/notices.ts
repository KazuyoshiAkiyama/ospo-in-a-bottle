// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { asIso, sql } from "./db";
import type { Actor } from "./types";

export async function listNotices(actor: Actor): Promise<{ title: string; body: string; href: string | null; createdAt: string }[]> {
  const roles = actor.roles?.length ? actor.roles : [actor.role];
  const marks = roles.map((_, index) => `$${index + 2}`).join(", ");
  const rows = await sql<{ title: string; body: string; href: string | null; created_at: unknown }>(
    `select title, body, href, created_at from notifications
     where user_id = $1 or role in (${marks})
     order by created_at desc
     limit 5`,
    [actor.id, ...roles],
  );
  return rows.map((row) => ({
    title: row.title,
    body: row.body,
    href: row.href,
    createdAt: asIso(row.created_at),
  }));
}

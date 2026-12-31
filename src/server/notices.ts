// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { asIso, sql } from "./db";
import { ADDRESSED } from "./roles";
import { inDisabledModule } from "./modules";
import type { Actor } from "./types";

export async function listNotices(actor: Actor): Promise<{ title: string; body: string; href: string | null; createdAt: string }[]> {
  const rows = await sql<{ title: string; body: string; href: string | null; created_at: unknown }>(
    `select title, body, href, created_at from notifications
     where user_id = $1
       or capability in (select capability_id from (${ADDRESSED}) where user_id = $1)
       or role in (select role_id from user_role_assignments where user_id = $1)
     order by created_at desc
     limit 5`,
    [actor.id],
  );
  return rows.map((row) => ({
    title: row.title,
    body: row.body,
    href: row.href && !inDisabledModule(row.href) ? row.href : null,
    createdAt: asIso(row.created_at),
  }));
}

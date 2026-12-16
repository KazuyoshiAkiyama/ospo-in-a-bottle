import { asIso, sql } from "./db";
import type { Actor } from "./types";

export async function listNotices(actor: Actor): Promise<{ title: string; body: string; href: string | null; createdAt: string }[]> {
  const rows = await sql<{ title: string; body: string; href: string | null; created_at: unknown }>(
    `select title, body, href, created_at from notifications
     where user_id = $1 or role = $2
     order by created_at desc
     limit 5`,
    [actor.id, actor.role],
  );
  return rows.map((row) => ({
    title: row.title,
    body: row.body,
    href: row.href,
    createdAt: asIso(row.created_at),
  }));
}

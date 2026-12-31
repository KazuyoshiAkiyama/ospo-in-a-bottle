// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import type { ArticleKind } from "./articles";
import { STARTER_ARTICLES, STARTER_BLOG_POSTS } from "./starters";
import { sql } from "@/src/server/db";

async function authorId(): Promise<string | null> {
  const rows = await sql<{ id: string }>(
    `select u.id from users u
     where u.active = true
     order by exists (
       select 1 from user_role_assignments a join role_capabilities c on c.role_id = a.role_id
       where a.user_id = u.id and c.capability_id = 'library.publish'
     ) desc, u.created_at
     limit 1`,
  );
  return rows[0]?.id ?? null;
}

export async function ensureStarterArticles(kind: ArticleKind): Promise<void> {
  const existing = await sql("select 1 from articles where kind = $1 limit 1", [kind]);
  if (existing[0]) return;
  const author = await authorId();
  if (!author) return;
  const insert = async (item: {
    category: string;
    language: string;
    slug: string;
    title: string;
    summary: string;
    tags: string[];
    example: boolean;
    bodyMd: string;
    daysAgo: number;
  }) => {
    const at = new Date(Date.now() - item.daysAgo * 86_400_000).toISOString();
    await sql(
      `insert into articles (id, kind, category, language, title, slug, summary, tags, body_md, author_id, status, example, published_at, published_by, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'published', $11, $12, $10, $12, $12)
       on conflict (kind, slug) do nothing`,
      [randomUUID(), kind, item.category, item.language, item.title, item.slug, item.summary, JSON.stringify(item.tags), item.bodyMd.trim() + "\n", author, item.example ? 1 : 0, at],
    );
  };
  if (kind === "library") {
    for (const [index, item] of STARTER_ARTICLES.entries()) {
      await insert({ ...item, daysAgo: 30 - index });
    }
  } else {
    for (const [index, item] of STARTER_BLOG_POSTS.entries()) {
      await insert({ ...item, category: "", example: false, daysAgo: 7 - index });
    }
  }
}

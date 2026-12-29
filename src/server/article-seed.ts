// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { STARTER_ARTICLES, STARTER_BLOG_POSTS } from "../shared/article-starters";
import { sql } from "./db";

let seeded: Promise<void> | null = null;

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

async function seed(): Promise<void> {
  const counts = await sql<{ kind: string; n: number }>("select kind, count(*) as n from articles group by kind");
  const has = (kind: string) => Number(counts.find((row) => row.kind === kind)?.n ?? 0) > 0;
  if (has("library") && has("blog")) return;
  seeded = null;
  const author = await authorId();
  if (!author) return;
  const insert = async (item: {
    kind: "blog" | "library";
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
      [randomUUID(), item.kind, item.category, item.language, item.title, item.slug, item.summary, JSON.stringify(item.tags), item.bodyMd.trim() + "\n", author, item.example ? 1 : 0, at],
    );
  };
  if (!has("library")) {
    for (const [index, item] of STARTER_ARTICLES.entries()) {
      await insert({ ...item, kind: "library", daysAgo: 30 - index });
    }
  }
  if (!has("blog")) {
    for (const [index, item] of STARTER_BLOG_POSTS.entries()) {
      await insert({ ...item, kind: "blog", category: "", example: false, daysAgo: 7 - index });
    }
  }
}

/** Adds the starter library articles and welcome blog posts once, when those tables are empty. */
export function ensureStarterArticles(): Promise<void> {
  seeded ??= seed().catch((error: unknown) => {
    seeded = null;
    throw error;
  });
  return seeded;
}

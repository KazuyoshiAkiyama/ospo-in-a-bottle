-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- Articles shared by the tech blog (kind = 'blog') and the reading library (kind = 'library').
create table if not exists articles (
  id text primary key,
  kind text not null check (kind in ('blog', 'library')),
  category text not null default '',
  language text not null default 'ja' check (language in ('ja', 'en')),
  title text not null,
  slug text not null,
  summary text not null default '',
  tags text not null default '[]',
  body_md text not null default '',
  author_id text not null references users (id),
  status text not null default 'draft' check (status in ('draft', 'published')),
  review_state text not null default 'none' check (review_state in ('none', 'requested', 'returned')),
  review_note text not null default '',
  example integer not null default 0,
  version integer not null default 1,
  published_at text,
  published_by text references users (id),
  created_at text not null default (now()),
  updated_at text not null default (now()),
  unique (kind, slug)
);

create index if not exists articles_kind_status_idx on articles (kind, status, published_at);
create index if not exists articles_author_idx on articles (author_id);

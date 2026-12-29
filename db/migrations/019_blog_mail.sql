-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- Opt-in blog email delivery. A missing row means the user has not opted in.
create table if not exists blog_subscriptions (
  user_id text primary key references users (id),
  opted_in integer not null default 0,
  token text not null unique,
  updated_at text not null default (now())
);

-- One mailing per article, so a post is never emailed twice.
create table if not exists blog_mailings (
  id text primary key,
  article_id text not null unique references articles (id),
  requested_by text references users (id),
  status text not null check (status in ('queued', 'sending', 'done', 'skipped')),
  skip_reason text not null default '',
  created_at text not null default (now()),
  finished_at text
);

-- One row per recipient per article. Unique, so nobody receives the same post twice.
create table if not exists blog_mail_deliveries (
  id text primary key,
  mailing_id text not null references blog_mailings (id),
  article_id text not null references articles (id),
  user_id text not null references users (id),
  status text not null check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  error text not null default '',
  updated_at text not null default (now()),
  unique (article_id, user_id)
);

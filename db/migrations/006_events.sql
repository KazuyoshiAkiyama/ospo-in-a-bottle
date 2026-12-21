-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
create table if not exists events (
  id text primary key,
  title text not null,
  url text not null,
  starts_on date,
  ends_on date,
  location text not null default '',
  organizer text not null default '',
  cfp_deadline date,
  status text not null check (status in ('candidate', 'published', 'rejected', 'archived')),
  recommended_by text references users (id),
  reviewed_by text references users (id),
  fiscal_year int not null,
  created_at text not null default (now())
);

-- SQLite cannot drop a CHECK constraint. Fresh databases already allow event types in 001.
alter table applications add column if not exists event_id text references events (id);

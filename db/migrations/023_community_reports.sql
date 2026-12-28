-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- Reports of community posts. Each report also opens an inquiry ticket for the OSPO.
create table if not exists community_reports (
  id text primary key,
  post_id text not null references community_posts (id),
  reporter_id text not null references users (id),
  reason text not null default '',
  ticket_id text references tickets (id),
  created_at text not null default (now()),
  unique (post_id, reporter_id)
);

create index if not exists community_reports_post_idx on community_reports (post_id);

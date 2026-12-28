-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- Community timeline. A root post has parent_id null and thread_id = id.
-- Replies point at the root post through thread_id.
create table if not exists community_posts (
  id text primary key,
  thread_id text not null,
  parent_id text references community_posts (id),
  reply_to_id text references community_posts (id),
  author_id text not null references users (id),
  body text not null,
  tags text not null default '[]',
  pinned_at text,
  pinned_by text references users (id),
  locked_at text,
  locked_by text references users (id),
  hidden_at text,
  hidden_by text references users (id),
  deleted_at text,
  edited_at text,
  last_activity_at text not null default (now()),
  created_at text not null default (now()),
  updated_at text not null default (now())
);

create index if not exists community_posts_thread_idx on community_posts (thread_id, created_at);
create index if not exists community_posts_author_idx on community_posts (author_id, created_at);

create table if not exists community_reactions (
  post_id text not null references community_posts (id),
  user_id text not null references users (id),
  kind text not null check (kind in ('like', 'thanks', 'celebrate', 'idea')),
  created_at text not null default (now()),
  primary key (post_id, user_id, kind)
);

create table if not exists community_thread_state (
  user_id text not null references users (id),
  thread_id text not null references community_posts (id),
  last_read_at text,
  muted integer not null default 0,
  primary key (user_id, thread_id)
);

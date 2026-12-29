-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- CFP help: one private draft per event and author, sharing, feedback, and reusable speaker bios.
create table if not exists cfp_drafts (
  id text primary key,
  event_id text not null references events (id),
  user_id text not null references users (id),
  title text not null default '',
  abstract text not null default '',
  audience text not null default '',
  takeaways text not null default '',
  outline text not null default '',
  bio text not null default '',
  talk_length text not null default '',
  talk_format text not null default '',
  checklist text not null default '{}',
  result text not null default 'preparing' check (result in ('preparing', 'submitted', 'accepted', 'declined')),
  application_id text references applications (id),
  created_at text not null default (now()),
  updated_at text not null default (now()),
  unique (event_id, user_id)
);

create index if not exists cfp_drafts_user_idx on cfp_drafts (user_id);

create table if not exists cfp_shares (
  draft_id text not null references cfp_drafts (id),
  user_id text not null references users (id),
  created_at text not null default (now()),
  primary key (draft_id, user_id)
);

create table if not exists cfp_comments (
  id text primary key,
  draft_id text not null references cfp_drafts (id),
  author_id text not null references users (id),
  body text not null,
  created_at text not null default (now())
);

create index if not exists cfp_comments_draft_idx on cfp_comments (draft_id, created_at);

create table if not exists speaker_profiles (
  user_id text primary key references users (id),
  bio text not null default '',
  updated_at text not null default (now())
);

create table if not exists cfp_reminders (
  draft_id text not null references cfp_drafts (id),
  days_before int not null,
  sent_at text not null default (now()),
  primary key (draft_id, days_before)
);

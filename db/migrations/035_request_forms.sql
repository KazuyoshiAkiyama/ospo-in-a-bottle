-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
create table project_repositories (
  repo_url text primary key,
  project_id text not null references projects (id)
);

create index project_repositories_project_idx on project_repositories (project_id);

alter table training_uploads add column purpose text not null default 'training' check (purpose in ('training', 'application'));

alter table training_files add column purpose text not null default 'training' check (purpose in ('training', 'application'));

-- The files that are added after a request is submitted. The files of the request itself are in its versions.
create table application_files (
  application_id text not null references applications (id),
  file_id text not null references training_files (id),
  field text not null,
  added_by text not null references users (id),
  added_at text not null default (now()),
  removed_at text,
  primary key (application_id, file_id)
);

alter table amounts add column currency text not null default 'JPY';

alter table amounts add column original_amount real;

alter table amounts add column original_currency text;

alter table amounts add column rate real;

alter table amounts add column rate_date text;

alter table amounts add column rate_source text;

alter table amounts add column rate_fetched_at text;

create table ticket_recipients (
  ticket_id text not null references tickets (id),
  user_id text not null references users (id),
  message text not null default '',
  forwarded_by text not null references users (id),
  forwarded_at text not null default (now()),
  removed_at text,
  primary key (ticket_id, user_id)
);

create index ticket_recipients_user_idx on ticket_recipients (user_id);

create table ticket_messages (
  id text primary key,
  ticket_id text not null references tickets (id),
  room text not null check (room in ('recipients', 'with_legal', 'ospo_only')),
  author_id text not null references users (id),
  body text not null,
  created_at text not null default (now())
);

create index ticket_messages_ticket_idx on ticket_messages (ticket_id, room, created_at);

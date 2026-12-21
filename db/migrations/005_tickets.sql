-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
create table if not exists tickets (
  id text primary key,
  title text not null,
  body text not null,
  category text not null default 'general',
  requester_id text not null references users (id),
  related_repo_url text not null default '',
  assignee_id text references users (id),
  status text not null check (status in ('new', 'in_progress', 'answered', 'converted', 'closed')),
  answer text not null default '',
  converted_to_type text,
  converted_to_id text,
  conversion_key text unique,
  converted_at text,
  converted_by text references users (id),
  resolution text not null default '',
  created_at text not null default (now()),
  updated_at text not null default (now())
);

create index if not exists tickets_requester_idx on tickets (requester_id);
create index if not exists tickets_status_idx on tickets (status);

alter table applications add column if not exists source_ticket_id text references tickets (id);

-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
create table if not exists project_insight_snapshots (
  id text primary key,
  project_id text not null references projects (id),
  payload text not null,
  fetched_at text not null,
  expires_at text not null,
  created_at text not null default (now())
);

create index if not exists project_insight_latest_idx
  on project_insight_snapshots (project_id, fetched_at desc);

create table if not exists project_insight_usage (
  source text not null,
  day date not null,
  calls int not null default 0,
  primary key (source, day)
);

create table if not exists project_insight_failures (
  project_id text primary key references projects (id),
  consecutive int not null default 0,
  first_failed_at text,
  last_failed_at text,
  reported integer not null default false
);

create unique index if not exists jobs_insight_active
  on jobs (json_extract(payload, '$.projectId'))
  where kind = 'project-insight' and status in ('queued', 'running');

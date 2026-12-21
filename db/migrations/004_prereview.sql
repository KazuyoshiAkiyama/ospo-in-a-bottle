-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
create table if not exists domain_events (
  id text primary key,
  event text not null,
  event_id text not null unique,
  occurred_at text not null default (now()),
  payload text not null
);

create table if not exists projects (
  id text primary key,
  name text not null,
  repo_url text not null unique,
  tier text not null check (tier in ('unset', 'preapproved', 'conditional', 'individual', 'prohibited')),
  conditions text not null default '',
  prohibition_reason text not null default '',
  status text not null check (status in ('candidate', 'approved', 'rereview', 'excluded')),
  decided_by text references users (id),
  decided_at text,
  expires_at text,
  rereview_reason text not null default '',
  metrics text not null default '{}',
  metrics_source text not null default 'manual',
  metrics_fetched_at text,
  created_at text not null default (now())
);

create table if not exists qualifications (
  id text primary key,
  developer_id text not null references users (id),
  status text not null check (status in ('draft', 'returned', 'manager_consent', 'ospo_review', 'qualified')),
  manager_id text not null references users (id),
  manager_consent_at text,
  training_checked_at text,
  conflict_of_interest integer not null default false,
  cla_signing_authority integer not null default false,
  account_usage_confirmed integer not null default false,
  note text not null default '',
  granted_at text,
  expires_at text,
  renewed_from text references qualifications (id),
  lock_version int not null default 1,
  created_at text not null default (now()),
  updated_at text not null default (now())
);

create index if not exists qualifications_developer_idx on qualifications (developer_id);

create table if not exists contribution_notifications (
  id text primary key,
  developer_id text not null references users (id),
  project_id text not null references projects (id),
  qualification_id text references qualifications (id),
  content text not null,
  contributed_at date,
  status text not null check (status in ('draft', 'notified', 'recorded', 'converted')),
  eligibility text not null default '{}',
  spot_check_target integer not null default false,
  fallback_application_id text references applications (id),
  fallback_reason text not null default '',
  fiscal_year int not null,
  out_of_scope integer not null default false,
  lock_version int not null default 1,
  created_at text not null default (now())
);

create index if not exists contribution_notifications_developer_idx on contribution_notifications (developer_id);

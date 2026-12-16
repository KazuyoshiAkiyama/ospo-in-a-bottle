create table if not exists domain_events (
  id uuid primary key,
  event text not null,
  event_id text not null unique,
  occurred_at timestamptz not null default now(),
  payload jsonb not null
);

create table if not exists projects (
  id uuid primary key,
  name text not null,
  repo_url text not null unique,
  tier text not null check (tier in ('unset', 'preapproved', 'conditional', 'individual', 'prohibited')),
  conditions text not null default '',
  prohibition_reason text not null default '',
  status text not null check (status in ('candidate', 'approved', 'rereview', 'excluded')),
  decided_by uuid references users (id),
  decided_at timestamptz,
  expires_at timestamptz,
  rereview_reason text not null default '',
  metrics jsonb not null default '{}'::jsonb,
  metrics_source text not null default 'manual',
  metrics_fetched_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists qualifications (
  id uuid primary key,
  developer_id uuid not null references users (id),
  status text not null check (status in ('draft', 'returned', 'manager_consent', 'ospo_review', 'qualified')),
  manager_id uuid not null references users (id),
  manager_consent_at timestamptz,
  training_checked_at timestamptz,
  conflict_of_interest boolean not null default false,
  cla_signing_authority boolean not null default false,
  account_usage_confirmed boolean not null default false,
  note text not null default '',
  granted_at timestamptz,
  expires_at timestamptz,
  renewed_from uuid references qualifications (id),
  lock_version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists qualifications_developer_idx on qualifications (developer_id);

create table if not exists contribution_notifications (
  id uuid primary key,
  developer_id uuid not null references users (id),
  project_id uuid not null references projects (id),
  qualification_id uuid references qualifications (id),
  content text not null,
  contributed_at date,
  status text not null check (status in ('draft', 'notified', 'recorded', 'converted')),
  eligibility jsonb not null default '{}'::jsonb,
  spot_check_target boolean not null default false,
  fallback_application_id uuid references applications (id),
  fallback_reason text not null default '',
  fiscal_year int not null,
  out_of_scope boolean not null default false,
  lock_version int not null default 1,
  created_at timestamptz not null default now()
);

create index if not exists contribution_notifications_developer_idx on contribution_notifications (developer_id);

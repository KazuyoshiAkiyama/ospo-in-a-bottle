create table if not exists jobs (
  id uuid primary key,
  kind text not null,
  payload jsonb not null default '{}',
  status text not null check (status in ('queued', 'running', 'done', 'failed')),
  run_at timestamptz not null default now(),
  locked_at timestamptz,
  attempts int not null default 0,
  last_error text not null default '',
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists jobs_claim_idx on jobs (created_at) where status = 'queued';

create unique index if not exists jobs_yearly_active
  on jobs ((payload->>'fiscalYear'))
  where kind = 'yearly-archive' and status in ('queued', 'running');

create unique index if not exists jobs_digest_done
  on jobs ((payload->>'date'))
  where kind = 'audit-digest' and status in ('queued', 'running', 'done');

create table if not exists archive_objects (
  id uuid primary key,
  purpose text not null check (purpose in ('yearly', 'audit-digest')),
  fiscal_year int,
  target text not null,
  object_key text not null,
  sha256 text not null,
  byte_size int not null,
  job_id uuid references jobs (id),
  created_at timestamptz not null default now()
);

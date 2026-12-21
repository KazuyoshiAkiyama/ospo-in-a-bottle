create table if not exists project_insight_snapshots (
  id uuid primary key,
  project_id uuid not null references projects (id),
  payload jsonb not null,
  fetched_at timestamptz not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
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
  project_id uuid primary key references projects (id),
  consecutive int not null default 0,
  first_failed_at timestamptz,
  last_failed_at timestamptz,
  reported boolean not null default false
);

create unique index if not exists jobs_insight_active
  on jobs ((payload->>'projectId'))
  where kind = 'project-insight' and status in ('queued', 'running');

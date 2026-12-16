create table users (
  id uuid primary key,
  email text not null unique,
  name text not null,
  role text not null check (role in ('developer', 'manager', 'ospo', 'legal', 'admin')),
  department text not null default '',
  manager_id uuid references users (id),
  password_hash text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table sessions (
  id text primary key,
  user_id uuid not null references users (id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table viewer_actors (
  viewer_sub text primary key,
  user_id uuid not null references users (id),
  updated_at timestamptz not null default now()
);

create table oidc_states (
  state text primary key,
  verifier text not null,
  expires_at timestamptz not null
);

create table settings (
  id int primary key,
  retention_years int not null,
  fiscal_year_start_month int not null,
  require_manager_approval boolean not null,
  require_legal_for_publication boolean not null,
  contribution_simple_route boolean not null,
  updated_at timestamptz not null default now(),
  constraint settings_singleton check (id = 1)
);

create table applications (
  id uuid primary key,
  type text not null check (type in ('contribution', 'publication')),
  title text not null,
  applicant_id uuid not null references users (id),
  manager_id uuid not null references users (id),
  fiscal_year int not null,
  status text not null check (status in (
    'draft', 'returned', 'manager_review', 'ospo_review', 'legal_review', 'completed', 'rejected'
  )),
  current_version int not null,
  lock_version int not null,
  policy jsonb not null,
  workflow_snapshot jsonb not null,
  form_snapshot jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index applications_status_idx on applications (status);
create index applications_applicant_idx on applications (applicant_id);
create index applications_manager_idx on applications (manager_id);
create index applications_fiscal_idx on applications (fiscal_year);
create index applications_type_idx on applications (type);

create table application_versions (
  id uuid primary key,
  application_id uuid not null references applications (id),
  version_number int not null,
  data jsonb not null,
  created_by uuid not null references users (id),
  reason text not null,
  comment text not null default '',
  created_at timestamptz not null default now(),
  unique (application_id, version_number)
);

create table audit_chain (
  id int primary key,
  last_hash text not null,
  constraint audit_chain_singleton check (id = 1)
);

insert into audit_chain (id, last_hash) values (1, 'GENESIS');

create table audit_events (
  id uuid primary key,
  seq bigserial not null unique,
  entity_type text not null,
  entity_id uuid,
  actor_user_id uuid references users (id),
  viewer_sub text,
  action text not null,
  from_status text,
  to_status text,
  comment text not null default '',
  payload jsonb not null,
  prev_hash text not null,
  hash text not null,
  event_at text not null,
  created_at timestamptz not null default now()
);

create index audit_events_entity_idx on audit_events (entity_type, entity_id);

create table amount_imports (
  id uuid primary key,
  filename text not null,
  content_hash text not null,
  profile_id text not null,
  mode text not null check (mode in ('add', 'replace')),
  confirm_reason text not null default '',
  row_count int not null,
  imported_by uuid not null references users (id),
  imported_at timestamptz not null default now(),
  status text not null check (status in ('committed', 'replaced'))
);

create index amount_imports_hash_idx on amount_imports (content_hash);

create table amounts (
  id uuid primary key,
  fiscal_year int not null,
  category text not null check (category in ('sponsor', 'exhibit')),
  title text not null,
  counterparty text not null default '',
  amount_jpy bigint not null,
  occurred_on date not null,
  reference_no text not null default '',
  note text not null default '',
  source_kind text not null check (source_kind in ('manual', 'csv')),
  source_label text not null,
  import_id uuid references amount_imports (id),
  imported_at timestamptz not null,
  created_by uuid not null references users (id),
  replaced_at timestamptz,
  created_at timestamptz not null default now()
);

create index amounts_fiscal_idx on amounts (fiscal_year);
create index amounts_active_idx on amounts (replaced_at);

create table notifications (
  id uuid primary key,
  user_id uuid references users (id),
  role text,
  title text not null,
  body text not null,
  href text,
  created_at timestamptz not null default now()
);

create index notifications_created_idx on notifications (created_at desc);

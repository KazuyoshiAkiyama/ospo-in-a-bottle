alter table settings add column if not exists extra jsonb not null default '{}'::jsonb;

alter table amount_imports add column if not exists profile_version int not null default 1;

alter table applications add column if not exists renewed_from uuid references applications (id);

create table if not exists training_records (
  id uuid primary key,
  user_id uuid not null references users (id),
  course_id text not null,
  completed_on date not null,
  expires_on date not null,
  recorded_by uuid not null references users (id),
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists training_records_user_course_idx on training_records (user_id, course_id);

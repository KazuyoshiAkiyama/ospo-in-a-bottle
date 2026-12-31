-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
create table training_courses (
  id text primary key,
  code text not null unique,
  kind text not null check (kind in ('link', 'content', 'in_person')),
  required integer not null default 0,
  validity_months integer not null check (validity_months between 1 and 120),
  status text not null check (status in ('draft', 'published', 'archived')),
  version integer not null default 1,
  created_at text not null default (now())
);

create table training_course_versions (
  course_id text not null references training_courses (id),
  version integer not null,
  content text not null,
  saved_by text references users (id),
  saved_at text not null default (now()),
  primary key (course_id, version)
);

create table training_files (
  id text primary key,
  name text not null,
  media_type text not null,
  size integer not null,
  sha256 text not null,
  uploaded_by text not null references users (id),
  created_at text not null default (now())
);

create table training_uploads (
  id text primary key,
  name text not null,
  size integer not null,
  created_by text not null references users (id),
  created_at text not null default (now())
);

create table training_sessions (
  id text primary key,
  course_id text not null references training_courses (id),
  starts_at text not null,
  ends_at text not null,
  place text not null,
  capacity integer not null check (capacity between 1 and 10000),
  cancelled_at text
);

create index training_sessions_course_idx on training_sessions (course_id, starts_at);

create table training_signups (
  session_id text not null references training_sessions (id),
  user_id text not null references users (id),
  signed_up_at text not null,
  cancelled_at text,
  attended_at text,
  attended_by text references users (id),
  primary key (session_id, user_id)
);

alter table training_records add column source text not null default 'staff' check (source in ('self', 'staff', 'csv', 'attendance'));

alter table training_records add column course_version integer;

alter table training_records add column session_id text references training_sessions (id);

alter table training_records add column confirmed_at text;

alter table training_records add column revoked_at text;

alter table training_records add column revoked_by text references users (id);

alter table training_records add column revoke_reason text not null default '';

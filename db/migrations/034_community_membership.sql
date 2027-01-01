-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- SQLite cannot change a check, so this makes the table again with one more type.
-- The foreign keys that point here are checked at the commit, when all rows are back.
pragma defer_foreign_keys = on;

-- Without this index, each row that is dropped or added scans the whole table for its renewals.
create index applications_renewed_idx on applications (renewed_from);

create temp table applications_copy as select * from applications;

drop table applications;

create table applications (
  id text primary key,
  type text not null check (type in ('contribution', 'publication', 'community_membership', 'event_attendance', 'event_talk', 'sponsorship')),
  title text not null,
  applicant_id text not null references users (id),
  manager_id text not null references users (id),
  fiscal_year int not null,
  status text not null check (status in (
    'draft', 'returned', 'manager_review', 'ospo_review', 'legal_review', 'approved', 'completed', 'rejected'
  )),
  current_version int not null,
  lock_version int not null,
  policy text not null,
  workflow_snapshot text not null,
  form_snapshot text not null,
  created_at text not null default (now()),
  updated_at text not null default (now()),
  renewed_from text references applications (id),
  source_ticket_id text references tickets (id),
  event_id text references events (id)
);

create index applications_renewed_idx on applications (renewed_from);

insert into applications (
  id, type, title, applicant_id, manager_id, fiscal_year, status, current_version, lock_version, policy,
  workflow_snapshot, form_snapshot, created_at, updated_at, renewed_from, source_ticket_id, event_id
)
select
  id, type, title, applicant_id, manager_id, fiscal_year, status, current_version, lock_version, policy,
  workflow_snapshot, form_snapshot, created_at, updated_at, renewed_from, source_ticket_id, event_id
from applications_copy;

drop table applications_copy;

create index applications_status_idx on applications (status);
create index applications_applicant_idx on applications (applicant_id);
create index applications_manager_idx on applications (manager_id);
create index applications_fiscal_idx on applications (fiscal_year);
create index applications_type_idx on applications (type);

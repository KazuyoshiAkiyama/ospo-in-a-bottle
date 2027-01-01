-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- SQLite cannot change a check, so this makes the table again with the new types.
-- The foreign keys that point here are checked at the commit, when all rows are back.
pragma defer_foreign_keys = on;

-- Without this index, each row that is dropped or added scans the whole table for its renewals.
create index applications_renewed_idx on applications (renewed_from);

create temp table applications_copy as select * from applications;

drop table applications;

create table applications (
  id text primary key,
  type text not null check (type in ('contribution', 'publication', 'project_registration', 'blanket_contribution', 'community_membership', 'event_attendance', 'event_talk', 'sponsorship')),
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

-- A payment for a membership is recorded with the other amounts, and points to the request that approved it.
create temp table amounts_copy as select * from amounts;

drop table amounts;

create table amounts (
  id text primary key,
  fiscal_year int not null,
  category text not null check (category in ('sponsor', 'exhibit', 'membership')),
  title text not null,
  counterparty text not null default '',
  amount_jpy bigint not null,
  occurred_on date not null,
  reference_no text not null default '',
  note text not null default '',
  source_kind text not null check (source_kind in ('manual', 'csv')),
  source_label text not null,
  import_id text references amount_imports (id),
  imported_at text not null,
  created_by text not null references users (id),
  replaced_at text,
  created_at text not null default (now()),
  application_id text references applications (id)
);

insert into amounts (
  id, fiscal_year, category, title, counterparty, amount_jpy, occurred_on, reference_no, note,
  source_kind, source_label, import_id, imported_at, created_by, replaced_at, created_at
)
select
  id, fiscal_year, category, title, counterparty, amount_jpy, occurred_on, reference_no, note,
  source_kind, source_label, import_id, imported_at, created_by, replaced_at, created_at
from amounts_copy;

drop table amounts_copy;

create index amounts_fiscal_idx on amounts (fiscal_year);
create index amounts_active_idx on amounts (replaced_at);
create index amounts_application_idx on amounts (application_id);

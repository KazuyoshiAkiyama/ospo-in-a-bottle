create table if not exists events (
  id uuid primary key,
  title text not null,
  url text not null,
  starts_on date,
  ends_on date,
  location text not null default '',
  organizer text not null default '',
  cfp_deadline date,
  status text not null check (status in ('candidate', 'published', 'rejected', 'archived')),
  recommended_by uuid references users (id),
  reviewed_by uuid references users (id),
  fiscal_year int not null,
  created_at timestamptz not null default now()
);

alter table applications drop constraint if exists applications_type_check;
alter table applications drop constraint if exists applications_status_check;
alter table applications add constraint applications_type_check
  check (type in ('contribution', 'publication', 'event_attendance', 'event_talk', 'sponsorship'));
alter table applications add constraint applications_status_check
  check (status in ('draft', 'returned', 'manager_review', 'ospo_review', 'legal_review', 'approved', 'completed', 'rejected'));

alter table applications add column if not exists event_id uuid references events (id);

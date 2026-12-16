create table if not exists tickets (
  id uuid primary key,
  title text not null,
  body text not null,
  category text not null default 'general',
  requester_id uuid not null references users (id),
  related_repo_url text not null default '',
  assignee_id uuid references users (id),
  status text not null check (status in ('new', 'in_progress', 'answered', 'converted', 'closed')),
  answer text not null default '',
  converted_to_type text,
  converted_to_id uuid,
  conversion_key text unique,
  converted_at timestamptz,
  converted_by uuid references users (id),
  resolution text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tickets_requester_idx on tickets (requester_id);
create index if not exists tickets_status_idx on tickets (status);

alter table applications add column if not exists source_ticket_id uuid references tickets (id);

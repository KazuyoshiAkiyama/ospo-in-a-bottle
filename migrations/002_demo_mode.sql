alter table settings add column if not exists demo_mode boolean not null default true;

create table if not exists user_roles (
  user_id uuid not null references users (id) on delete cascade,
  role text not null check (role in ('developer', 'manager', 'ospo', 'legal', 'admin')),
  primary key (user_id, role)
);

insert into user_roles (user_id, role)
select id, role from users
on conflict do nothing;

-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
alter table settings add column if not exists demo_mode integer not null default true;

create table if not exists user_roles (
  user_id text not null references users (id) on delete cascade,
  role text not null check (role in ('developer', 'manager', 'ospo', 'legal', 'admin')),
  primary key (user_id, role)
);

insert into user_roles (user_id, role)
select id, role from users
where true
on conflict do nothing;

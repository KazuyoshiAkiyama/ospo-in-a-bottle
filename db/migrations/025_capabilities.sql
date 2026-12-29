-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- The capabilities of each role come from config/roles.yaml when the app starts.
create table capabilities (
  id text primary key,
  label_ja text not null,
  label_en text not null
);

create table roles (
  id text primary key,
  label_ja text not null,
  label_en text not null,
  builtin integer not null default 0,
  customized integer not null default 0
);

create table role_capabilities (
  role_id text not null references roles (id) on delete cascade,
  capability_id text not null references capabilities (id),
  primary key (role_id, capability_id)
);

create table user_role_assignments (
  user_id text not null references users (id) on delete cascade,
  role_id text not null references roles (id),
  assigned_by text references users (id),
  assigned_at text not null default (now()),
  primary key (user_id, role_id)
);

create table user_capabilities (
  user_id text not null references users (id) on delete cascade,
  capability_id text not null references capabilities (id),
  granted_by text references users (id),
  expires_at text,
  created_at text not null default (now()),
  primary key (user_id, capability_id)
);

insert into roles (id, label_ja, label_en, builtin) values
  ('developer', '申請者', 'Applicant', 1),
  ('manager', '上長', 'Manager', 1),
  ('ospo', 'OSPO', 'OSPO', 1),
  ('legal', '法務', 'Legal', 1),
  ('admin', '管理者', 'Admin', 1);

insert into user_role_assignments (user_id, role_id)
select user_id, role from user_roles
union
select u.id, u.role from users u
where not exists (select 1 from user_roles r where r.user_id = u.id);

alter table notifications add column capability text;

-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- Idempotent repair for databases that already have qualification history.
-- Safe to run after 012/013, including when a developer has more than one qualification.
alter table qualifications add column if not exists scopes text not null default '[]';
alter table qualifications add column if not exists review_notes text not null default '';
alter table qualifications add column if not exists granted_by text references users (id);

create table if not exists qualification_accounts (
  id text primary key,
  qualification_id text not null references qualifications (id) on delete cascade,
  platform text not null,
  handle text not null,
  profile_url text not null default '',
  company_email_linked integer not null default false,
  cla_dco_linked integer not null default false,
  created_at text not null default (now()),
  unique (qualification_id, platform, handle)
);

create index if not exists qualification_accounts_qualification_idx on qualification_accounts (qualification_id);

alter table contribution_notifications add column if not exists change_url text not null default '';
alter table contribution_notifications add column if not exists change_category text not null default '';

insert into qualification_accounts (id, qualification_id, platform, handle, profile_url, company_email_linked, cla_dco_linked)
select v.id, q.id, v.platform, v.handle, v.profile_url, true, true
from (
  select q.id, q.developer_id
  from qualifications q
  where q.id = (
    select q2.id from qualifications q2
    where q2.developer_id = q.developer_id
    order by q2.created_at desc, q2.id desc
    limit 1
  )
) q
join (
  select '11111111-1111-4111-8111-111111111111' as developer_id, '77777777-7777-4777-8777-777777777701' as id, 'github' as platform, 'misaki-tanaka-dev' as handle, 'https://github.com/misaki-tanaka-dev' as profile_url
  union all select '11111111-1111-4111-8111-111111111111', '77777777-7777-4777-8777-777777777702', 'huggingface', 'misaki-tanaka', 'https://huggingface.co/misaki-tanaka'
  union all select '22222222-2222-4222-8222-222222222222', '77777777-7777-4777-8777-777777777703', 'github', 'sho-suzuki-dev', 'https://github.com/sho-suzuki-dev'
  union all select '22222222-2222-4222-8222-222222222222', '77777777-7777-4777-8777-777777777704', 'huggingface', 'sho-suzuki', 'https://huggingface.co/sho-suzuki'
  union all select '33333333-3333-4333-8333-333333333333', '77777777-7777-4777-8777-777777777705', 'github', 'ren-sato-ospo', 'https://github.com/ren-sato-ospo'
  union all select '33333333-3333-4333-8333-333333333333', '77777777-7777-4777-8777-777777777706', 'huggingface', 'ren-sato', 'https://huggingface.co/ren-sato'
) as v
  on q.developer_id = v.developer_id
where not exists (
  select 1 from qualification_accounts a
  where a.qualification_id = q.id and a.platform = v.platform and a.handle = v.handle
)
and not exists (
  select 1 from qualification_accounts a where a.id = v.id
);

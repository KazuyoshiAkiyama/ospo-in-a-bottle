-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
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

-- Backfill demo qualification details when those users already exist.
-- Fresh databases have no demo users yet; bootstrap fills them after seed.
insert into qualifications (
  id, developer_id, status, manager_id, note, conflict_of_interest, cla_signing_authority,
  account_usage_confirmed, granted_at, expires_at, scopes, review_notes, granted_by
)
select
  '66666666-6666-4666-8666-666666666661',
  '22222222-2222-4222-8222-222222222222',
  'qualified',
  '55555555-5555-4555-8555-555555555555',
  '開発部のメンテナーとして、担当リポジトリへの業務貢献を行う。',
  false, true, true, now(), ahead('12 months'),
  '["repository_maintainer","cla_dco"]',
  '担当リポジトリのメンテナー権限を確認済み。CLA署名の対象。',
  '33333333-3333-4333-8333-333333333333'
where exists (select 1 from users where id = '22222222-2222-4222-8222-222222222222')
  and exists (select 1 from users where id = '55555555-5555-4555-8555-555555555555')
  and exists (select 1 from users where id = '33333333-3333-4333-8333-333333333333')
  and not exists (select 1 from qualifications where developer_id = '22222222-2222-4222-8222-222222222222');

insert into qualifications (
  id, developer_id, status, manager_id, note, conflict_of_interest, cla_signing_authority,
  account_usage_confirmed, granted_at, expires_at, scopes, review_notes, granted_by
)
select
  '66666666-6666-4666-8666-666666666662',
  '33333333-3333-4333-8333-333333333333',
  'qualified',
  '55555555-5555-4555-8555-555555555555',
  'OSPOとして、モデルとデータセットの公開手順を確認する。',
  false, true, true, now(), ahead('12 months'),
  '["ai_publishing","business_contribution"]',
  'Hugging Face上の公開アカウントと、業務利用の範囲を確認済み。',
  '55555555-5555-4555-8555-555555555555'
where exists (select 1 from users where id = '33333333-3333-4333-8333-333333333333')
  and exists (select 1 from users where id = '55555555-5555-4555-8555-555555555555')
  and not exists (select 1 from qualifications where developer_id = '33333333-3333-4333-8333-333333333333');

update qualifications
set scopes = '["business_contribution","cla_dco"]',
    review_notes = case when review_notes = '' then '必須研修の受講と、GitHubおよびHugging Faceの業務アカウントを確認して付与。' else review_notes end,
    granted_by = coalesce(granted_by, '33333333-3333-4333-8333-333333333333')
where developer_id = '11111111-1111-4111-8111-111111111111'
  and scopes = '[]'
  and exists (select 1 from users where id = '33333333-3333-4333-8333-333333333333');

-- A developer can already have more than one qualification (a renewal, a return, a second application).
-- Attach each demo account to the latest qualification only, and never reuse an account id.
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

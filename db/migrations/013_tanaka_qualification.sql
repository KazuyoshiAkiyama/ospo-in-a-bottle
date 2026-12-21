-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- Existing demo databases may already have users but no qualification for Tanaka.
insert into qualifications (
  id, developer_id, status, manager_id, note, conflict_of_interest, cla_signing_authority,
  account_usage_confirmed, granted_at, expires_at, scopes, review_notes, granted_by
)
select
  '66666666-6666-4666-8666-666666666663',
  '11111111-1111-4111-8111-111111111111',
  'qualified',
  '22222222-2222-4222-8222-222222222222',
  '業務として、担当するOSSへの貢献と公開を行う。',
  false, true, true, now(), ahead('12 months'),
  '["business_contribution","cla_dco"]',
  '必須研修の受講と、GitHubおよびHugging Faceの業務アカウントを確認して付与。',
  '33333333-3333-4333-8333-333333333333'
where exists (select 1 from users where id = '11111111-1111-4111-8111-111111111111')
  and exists (select 1 from users where id = '22222222-2222-4222-8222-222222222222')
  and exists (select 1 from users where id = '33333333-3333-4333-8333-333333333333')
  and not exists (select 1 from qualifications where developer_id = '11111111-1111-4111-8111-111111111111');

insert into qualification_accounts (id, qualification_id, platform, handle, profile_url, company_email_linked, cla_dco_linked)
select v.id, q.id, v.platform, v.handle, v.profile_url, true, true
from (
  select id
  from qualifications
  where developer_id = '11111111-1111-4111-8111-111111111111'
  order by created_at desc, id desc
  limit 1
) q
join (
  select '77777777-7777-4777-8777-777777777701' as id, 'github' as platform, 'misaki-tanaka-dev' as handle, 'https://github.com/misaki-tanaka-dev' as profile_url
  union all select '77777777-7777-4777-8777-777777777702', 'huggingface', 'misaki-tanaka', 'https://huggingface.co/misaki-tanaka'
) as v
  on true
where not exists (
  select 1 from qualification_accounts a
  where a.qualification_id = q.id and a.platform = v.platform and a.handle = v.handle
)
and not exists (
  select 1 from qualification_accounts a where a.id = v.id
);

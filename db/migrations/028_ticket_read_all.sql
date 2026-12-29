-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- Whoever handles all inquiries could already read them. This also covers edited roles and individual grants.
insert into capabilities (id, label_ja, label_en) values ('ticket.read.all', 'すべての問い合わせを見る', 'View all inquiries')
on conflict (id) do nothing;

insert into role_capabilities (role_id, capability_id)
select role_id, 'ticket.read.all' from role_capabilities where capability_id = 'ticket.manage'
on conflict do nothing;

insert into user_capabilities (user_id, capability_id, granted_by, expires_at, created_at)
select user_id, 'ticket.read.all', granted_by, expires_at, created_at from user_capabilities where capability_id = 'ticket.manage'
on conflict do nothing;

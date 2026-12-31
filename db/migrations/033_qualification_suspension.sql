-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
alter table qualifications add column suspended_at text;

alter table qualifications add column suspended_by text references users (id);

alter table qualifications add column suspend_reason text not null default '';

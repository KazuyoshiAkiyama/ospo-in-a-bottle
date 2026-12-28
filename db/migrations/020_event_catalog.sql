-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- Event catalog: how people attend, the CFP site, and per-event CFP length limits.
alter table events add column if not exists format text not null default '';
alter table events add column if not exists cfp_url text not null default '';
alter table events add column if not exists cfp_limits text not null default '{}';

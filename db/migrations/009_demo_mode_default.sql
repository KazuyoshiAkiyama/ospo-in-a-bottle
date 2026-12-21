-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- 以前の初期値で入ったデモモードを、出荷時の既定に合わせる。
-- ローカルのデモは OSPO_DEMO_MODE=true がこの値より優先される。
update settings set demo_mode = false where id = 1;

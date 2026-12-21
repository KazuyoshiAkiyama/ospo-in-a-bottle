-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- Replace the owner handle in display names. Keep id, email, and roles unchanged.
update users
set name = 'Portal Admin'
where instr(name, 'マフマフ') > 0;

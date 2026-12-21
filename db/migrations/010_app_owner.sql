-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- 公開先の最初のサインインを、このアプリの所有者として残す。
-- 以降の閲覧者には、この行が一致したときだけ管理者を付ける。
create table if not exists app_owner (
  id int primary key,
  viewer_sub text not null,
  constraint app_owner_singleton check (id = 1)
);

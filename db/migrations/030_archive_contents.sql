-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
create table archive_contents (
  archive_id text primary key references archive_objects (id),
  bytes blob not null
);

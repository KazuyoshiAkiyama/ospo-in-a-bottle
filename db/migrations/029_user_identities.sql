-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
create table user_identities (
  issuer text not null,
  subject text not null,
  user_id text not null references users (id),
  created_at text not null default (now()),
  primary key (issuer, subject),
  unique (issuer, user_id)
);

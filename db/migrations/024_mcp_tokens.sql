-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- Personal access tokens for the MCP endpoint. Only a SHA-256 hash of each token is stored.
create table if not exists mcp_tokens (
  id text primary key,
  user_id text not null references users (id),
  name text not null,
  token_hash text not null unique,
  token_hint text not null,
  scope text not null check (scope in ('read', 'write')),
  expires_at text not null,
  last_used_at text,
  revoked_at text,
  created_at text not null default (now())
);

create index if not exists mcp_tokens_user_idx on mcp_tokens (user_id);

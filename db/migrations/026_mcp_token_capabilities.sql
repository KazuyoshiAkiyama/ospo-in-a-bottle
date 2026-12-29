-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- What each MCP token may do. capability_id has no foreign key, because the capabilities table is filled when the app starts.
create table if not exists mcp_token_capabilities (
  token_id text not null references mcp_tokens (id) on delete cascade,
  capability_id text not null,
  primary key (token_id, capability_id)
);

-- Tokens made before this migration keep what their scope covered. They do not get newer features.
with granted (scope, capability_id) as (
  values
    ('read', 'application.read.own'),
    ('read', 'application.read.team'),
    ('read', 'application.read.all'),
    ('read', 'project.read'),
    ('read', 'training.read.own'),
    ('read', 'ticket.read.own'),
    ('read', 'events.read'),
    ('write', 'application.create'),
    ('write', 'events.apply'),
    ('write', 'ticket.create')
)
insert into mcp_token_capabilities (token_id, capability_id)
select t.id, g.capability_id from mcp_tokens t join granted g on g.scope = 'read' or g.scope = t.scope
where true
on conflict do nothing;

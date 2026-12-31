-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0

update jobs
  set payload = json_set(json_remove(payload, '$.date'), '$.partialDate', json_extract(payload, '$.date'))
  where kind = 'audit-digest' and status = 'done' and json_extract(payload, '$.date') is not null;

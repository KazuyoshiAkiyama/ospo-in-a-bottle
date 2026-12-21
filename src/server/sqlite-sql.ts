// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
/** Translate the PostgreSQL dialect still used by queries into SQLite. */
export function toSqlite(sql: string): string {
  let text = sql;
  text = text.replace(/\bfor update skip locked\b/gi, "");
  text = text.replace(/\bfor update of \w+/gi, "");
  text = text.replace(/\bfor update\b/gi, "");
  text = text.replace(/\bilike\b/gi, "like");
  text = text.replace(/([A-Za-z_][\w.]*)\s*->>\s*'([^']+)'/g, "cast(json_extract($1, '$.$2') as text)");
  text = text.replace(/=\s*any\s*\(\s*(\$\d+)(?:::[a-zA-Z\[\]]+)?\s*\)/gi, "in (select value from json_each($1))");
  text = text.replace(
    /jsonb_set\(\s*([A-Za-z_][\w.]*)\s*,\s*'\{([^}]+)\}'\s*,\s*'true'\s*\)/gi,
    "json_set($1, '$.$2', json('true'))",
  );
  text = text.replace(/position\((.+?) in ([^)]+)\)/gi, "instr($2, $1)");
  text = text.replace(/now\(\)\s*-\s*interval\s*'([^']+)'/gi, "ago('$1')");
  text = text.replace(/now\(\)\s*\+\s*interval\s*'([^']+)'/gi, "ahead('$1')");
  text = text.replace(/([A-Za-z_][\w.]*|\$\d+)::date::text/gi, "date($1)");
  text = text.replace(/([A-Za-z_][\w.]*|\$\d+)::date/gi, "date($1)");
  text = text.replace(/::(jsonb|timestamptz|timestamp|text\[\]|text|int|integer|bigint|boolean|uuid)/gi, "");
  return text;
}

export function bindParams(sql: string, params: unknown[]): { sql: string; params: unknown[] } {
  const bound: unknown[] = [];
  const text = sql.replace(/\$(\d+)/g, (_match, index: string) => {
    bound.push(normalizeParam(params[Number(index) - 1]));
    return "?";
  });
  return { sql: text, params: bound };
}

function normalizeParam(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return JSON.stringify(value);
  return value;
}

export function shiftIso(spec: string, direction: 1 | -1): string {
  const match = /^(\d+)\s+(minute|minutes|day|days|month|months)$/i.exec(spec.trim());
  if (!match) throw new Error(`unsupported interval ${spec}`);
  const amount = Number(match[1]) * direction;
  const unit = match[2].toLowerCase();
  const date = new Date();
  if (unit.startsWith("minute")) date.setUTCMinutes(date.getUTCMinutes() + amount);
  else if (unit.startsWith("day")) date.setUTCDate(date.getUTCDate() + amount);
  else date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString();
}

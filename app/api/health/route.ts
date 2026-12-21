// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { sql, readyDatabase } from "@/src/server/db";
import { json } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    await readyDatabase();
    await sql("select 1 as ok");
    return json({ ok: true });
  } catch {
    return json({ ok: false }, 503);
  }
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { json, withActor } from "@/src/server/http";
import { listNotes } from "@/src/server/prereview";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => json(await listNotes(actor)));
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { withActor } from "@/src/server/http";
import { serveFile } from "@/src/server/training-files";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withActor(request, async (actor) => serveFile(actor, (await params).id, request.headers.get("range")));
}

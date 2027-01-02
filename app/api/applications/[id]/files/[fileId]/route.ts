// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { changeAddedFile, serveApplicationFile } from "@/src/server/application-files";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string; fileId: string }> };

export async function GET(request: Request, { params }: Context) {
  return withActor(request, async (actor) => {
    const { id, fileId } = await params;
    return serveApplicationFile(actor, id, fileId, request.headers.get("range"));
  });
}

export async function POST(request: Request, { params }: Context) {
  return withActor(request, async (actor) => {
    const { id, fileId } = await params;
    const body = (await request.json().catch(() => null)) as { field?: unknown; remove?: unknown } | null;
    await changeAddedFile({ actor, applicationId: id, fileId, field: String(body?.field ?? ""), remove: body?.remove === true });
    return json({ ok: true });
  });
}

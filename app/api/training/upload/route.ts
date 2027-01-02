// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { receiveChunk, startUpload } from "@/src/server/training-files";
import { CHUNK_BYTES } from "@/src/shared/training";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = ((await request.json().catch(() => null)) ?? {}) as { name?: unknown; size?: unknown; purpose?: unknown };
    return json(await startUpload(actor, { name: String(body.name ?? ""), size: Number(body.size), purpose: body.purpose === "application" ? "application" : "training" }));
  });
}

export async function PUT(request: Request) {
  return withActor(request, async (actor) => {
    const url = new URL(request.url);
    const declared = Number(request.headers.get("content-length"));
    if (!(declared > 0 && declared <= CHUNK_BYTES)) throw new AppError("ファイルを正しく受け取れませんでした。もう一度選んでください", 400, "validation");
    const bytes = Buffer.from(await request.arrayBuffer());
    return json(await receiveChunk(actor, { id: url.searchParams.get("id") ?? "", offset: Number(url.searchParams.get("offset")), declared, bytes }));
  });
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { listProjects, registerProject } from "@/src/server/prereview";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => json(await listProjects(actor)));
}

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as { name?: string; repoUrl?: string } | null;
    if (!body?.name || !body.repoUrl) throw new AppError("名前とリポジトリURLを入力してください", 400, "validation");
    return json(await registerProject({ actor, name: body.name, repoUrl: body.repoUrl }));
  });
}

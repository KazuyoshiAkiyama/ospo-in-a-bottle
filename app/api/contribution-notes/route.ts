// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { listNotes, submitContributionNote } from "@/src/server/prereview";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => json(await listNotes(actor)));
}

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as {
      projectId?: string;
      content?: string;
      outOfScope?: boolean;
      contributedOn?: string;
      changeUrl?: string;
      changeCategory?: string;
    } | null;
    if (!body?.projectId || !body.content) throw new AppError("プロジェクトと内容を入力してください", 400, "validation");
    return json(
      await submitContributionNote({
        actor,
        projectId: body.projectId,
        content: body.content,
        outOfScope: body.outOfScope === true,
        contributedOn: body.contributedOn,
        changeUrl: body.changeUrl,
        changeCategory: body.changeCategory,
      }),
    );
  });
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { recommendEvent } from "@/src/server/events";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as {
      title?: string;
      url?: string;
      startsOn?: string;
      location?: string;
    } | null;
    if (!body?.title || !body.url) throw new AppError("イベント名とURLを入力してください", 400, "validation");
    return json(
      await recommendEvent({
        actor,
        title: body.title,
        url: body.url,
        startsOn: body.startsOn,
        location: body.location,
      }),
    );
  });
}

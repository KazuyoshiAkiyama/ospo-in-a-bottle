// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { getBlogSubscription, setBlogSubscription } from "@/src/server/blog-mail";
import { requireModule } from "@/src/server/modules";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => {
    requireModule("articles");
    return json(await getBlogSubscription(actor));
  });
}

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as { optedIn?: boolean } | null;
    if (typeof body?.optedIn !== "boolean") throw new AppError("入力が不正です", 400, "validation");
    await setBlogSubscription(actor, body.optedIn);
    return json(await getBlogSubscription(actor));
  });
}

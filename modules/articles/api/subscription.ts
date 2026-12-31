// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { getBlogSubscription, setBlogSubscription } from "../blog-mail";
import { AppError } from "@/src/server/errors";
import type { ApiContext } from "@/modules/server-types";
import { json } from "@/src/server/http";

export async function GET(_request: Request, { actor }: ApiContext) {
  return json(await getBlogSubscription(actor));
}

export async function POST(request: Request, { actor }: ApiContext) {
  const body = (await request.json().catch(() => null)) as { optedIn?: boolean } | null;
  if (typeof body?.optedIn !== "boolean") throw new AppError("入力が不正です", 400, "validation");
  await setBlogSubscription(actor, body.optedIn);
  return json(await getBlogSubscription(actor));
}

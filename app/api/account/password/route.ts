// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { changeOwnPassword, ownPasswordState } from "@/src/server/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => json(await ownPasswordState(actor)));
}

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as {
      currentPassword?: string;
      newPassword?: string;
      confirmPassword?: string;
    } | null;
    if (!body?.currentPassword || !body.newPassword || !body.confirmPassword) {
      throw new AppError("入力内容を確認してください", 400, "validation");
    }
    await changeOwnPassword(actor, {
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      confirmPassword: body.confirmPassword,
    });
    return json({ ok: true });
  });
}

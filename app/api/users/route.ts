// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { createManagedUser, listManagedUsers } from "@/src/server/accounts";
import type { Role } from "@/src/server/types";

const ROLES = new Set<Role>(["developer", "manager", "ospo", "legal", "admin"]);

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => json(await listManagedUsers(actor)));
}

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as {
      name?: string;
      email?: string;
      department?: string;
      managerId?: string | null;
      roles?: unknown;
      password?: string;
    } | null;
    if (!body?.name || !body.email || !body.password) throw new AppError("入力内容を確認してください", 400, "validation");
    if (!Array.isArray(body.roles) || body.roles.some((role) => typeof role !== "string" || !ROLES.has(role as Role))) {
      throw new AppError("ロールが不正です", 400, "validation");
    }
    return json(
      await createManagedUser(actor, {
        name: body.name,
        email: body.email,
        department: body.department,
        managerId: body.managerId,
        roles: body.roles as Role[],
        password: body.password,
      }),
    );
  });
}

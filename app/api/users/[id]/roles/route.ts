// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import type { Role } from "@/src/server/types";
import { setUserRoles } from "@/src/server/users";

const ROLES = new Set<Role>(["developer", "manager", "ospo", "legal", "admin"]);

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as { roles?: unknown } | null;
    if (!Array.isArray(body?.roles) || body.roles.some((role) => typeof role !== "string" || !ROLES.has(role as Role))) {
      throw new AppError("ロールが不正です", 400, "validation");
    }
    const roles = await setUserRoles(actor, id, body.roles as Role[]);
    return json({ roles });
  });
}

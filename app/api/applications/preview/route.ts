// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { previewRoute } from "@/src/server/applications";
import { json, withActor } from "@/src/server/http";
import type { AppType } from "@/src/server/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = ((await request.json().catch(() => null)) ?? {}) as { applicationId?: string; type?: AppType; data?: unknown };
    return json(await previewRoute({ actor, applicationId: body.applicationId, type: typeof body.type === "string" ? body.type : undefined, data: body.data }));
  });
}

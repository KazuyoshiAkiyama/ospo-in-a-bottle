// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { json, withActor } from "@/src/server/http";
import { featureEnabled } from "@/src/server/features";
import { mcpNotFound } from "@/src/server/mcp/http";
import { createOwnToken, listOwnTokens } from "@/src/server/mcp/tokens";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!featureEnabled("mcp")) return mcpNotFound();
  return withActor(request, async (actor) => json({ tokens: await listOwnTokens(actor) }));
}

export async function POST(request: Request) {
  if (!featureEnabled("mcp")) return mcpNotFound();
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as { name?: unknown; capabilities?: unknown; expiresInDays?: unknown } | null;
    const created = await createOwnToken(actor, body ?? {});
    return json(created, 201);
  });
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { json, withActor } from "@/src/server/http";
import { featureEnabled } from "@/src/server/features";
import { mcpNotFound } from "@/src/server/mcp/http";
import { revokeOwnToken } from "@/src/server/mcp/tokens";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!featureEnabled("mcp")) return mcpNotFound();
  return withActor(request, async (actor) => {
    const { id } = await context.params;
    return json({ token: await revokeOwnToken(actor, id) });
  });
}

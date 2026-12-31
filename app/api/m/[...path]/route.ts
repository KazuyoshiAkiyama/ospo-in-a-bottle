// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { routeOf } from "@/modules/manifests";
import { moduleRoutes } from "@/modules/routes";
import type { Method } from "@/modules/server-types";
import { AppError, errorResponse } from "@/src/server/errors";
import { withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function dispatch(request: Request, context: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const hit = routeOf("api", (await context.params).path);
  const routes = hit && moduleRoutes[hit.id];
  if (!routes) return errorResponse(new AppError("見つかりません", 404, "not_found"));
  const method = (request.method === "HEAD" ? "GET" : request.method) as Method;
  const open = routes.publicApi?.[hit.route]?.[method];
  if (open) return open(request).catch(errorResponse);
  const handler = routes.api[hit.route]?.[method];
  if (!handler) return new Response(null, { status: 405 });
  return withActor(request, (actor) => handler(request, { actor, params: hit.params }));
}

export { dispatch as GET, dispatch as POST, dispatch as PUT, dispatch as PATCH, dispatch as DELETE };

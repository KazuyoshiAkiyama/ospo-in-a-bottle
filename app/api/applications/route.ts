import { createApplication } from "@/src/server/applications";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import type { AppType } from "@/src/server/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as {
      type?: string;
      fiscalYear?: number;
      data?: unknown;
      submit?: boolean;
    } | null;
    if (body?.type !== "contribution" && body?.type !== "publication") {
      throw new AppError("申請種別が不正です", 400, "validation");
    }
    const created = await createApplication({
      actor,
      type: body.type as AppType,
      fiscalYear: Number(body.fiscalYear),
      data: body.data,
      submit: body.submit === true,
    });
    return json(created);
  });
}

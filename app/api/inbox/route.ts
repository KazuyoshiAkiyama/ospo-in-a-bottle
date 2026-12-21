import { listInbox } from "@/src/server/applications";
import { json, withActor } from "@/src/server/http";
import { nextReviewId } from "@/src/shared/navigation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => {
    const current = new URL(request.url).searchParams.get("except") ?? "";
    const items = await listInbox(actor);
    return json({
      items,
      nextId: nextReviewId(items, current),
    });
  });
}

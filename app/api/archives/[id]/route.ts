import { openArchiveDownload } from "@/src/server/archive";
import { download, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return withActor(request, async (actor) => {
    const { id } = await context.params;
    const file = await openArchiveDownload(actor, id);
    return download(file.bytes, file.contentType, file.filename);
  });
}

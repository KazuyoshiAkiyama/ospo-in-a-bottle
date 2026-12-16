import { importAmounts } from "@/src/server/amounts";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("ファイルを選んでください", 400, "file_missing");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mode = form.get("mode") === "replace" ? "replace" : "add";
    const result = await importAmounts({
      actor,
      filename: file.name,
      bytes,
      confirm: form.get("confirm") === "yes",
      mode,
      reason: String(form.get("reason") ?? ""),
    });
    return json(result);
  });
}

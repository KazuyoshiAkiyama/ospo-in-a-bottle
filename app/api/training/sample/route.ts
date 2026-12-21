import { download, withActor } from "@/src/server/http";
import { canRecordTraining, sampleTrainingCsv } from "@/src/server/training";
import { AppError } from "@/src/server/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => {
    if (!canRecordTraining(actor)) throw new AppError("受講記録を登録できるのは OSPO と管理者です", 403, "forbidden");
    return download(Buffer.from(sampleTrainingCsv(), "utf8"), "text/csv; charset=utf-8", "training-sample.csv");
  });
}

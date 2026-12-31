// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { json, withActor } from "@/src/server/http";
import { readCourseInput } from "@/src/server/training-input";
import { saveCourse } from "@/src/server/training-courses";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const { input, confirmed } = await readCourseInput(request);
    return json(await saveCourse(actor, input, null, confirmed));
  });
}

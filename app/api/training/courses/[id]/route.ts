// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { cancelSession, confirmAttendance, reportCompletion, saveCourse, saveSession, signUp } from "@/src/server/training-courses";
import { readCourseInput } from "@/src/server/training-input";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withActor(request, async (actor) => {
    const { id } = await params;
    const { input, version, confirmed } = await readCourseInput(request);
    return json(await saveCourse(actor, input, { id, version }, confirmed));
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withActor(request, async (actor) => {
    const { id } = await params;
    const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const text = (key: string) => String(body[key] ?? "");
    switch (body.action) {
      case "complete":
        return json(await reportCompletion(actor, id));
      case "add_session":
        return json(await saveSession(actor, id, { startsAt: text("startsAt"), endsAt: text("endsAt"), place: text("place"), capacity: Number(body.capacity) }));
      case "cancel_session":
        await cancelSession(actor, text("sessionId"));
        return json({ ok: true });
      case "sign_up":
      case "leave":
        await signUp(actor, text("sessionId"), body.action === "sign_up");
        return json({ ok: true });
      case "attend":
        return json(await confirmAttendance(actor, text("sessionId"), text("userId")));
      default:
        throw new AppError("操作が不正です", 400, "validation");
    }
  });
}

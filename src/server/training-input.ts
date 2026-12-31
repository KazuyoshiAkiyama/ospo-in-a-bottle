// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { CourseInput } from "../shared/training";

export async function readCourseInput(request: Request): Promise<{ input: CourseInput; version: number; confirmed: boolean }> {
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const text = (key: string) => String(body[key] ?? "");
  return {
    input: {
      code: text("code"),
      kind: text("kind") as CourseInput["kind"],
      required: body.required === true,
      validityMonths: Number(body.validityMonths),
      status: text("status") as CourseInput["status"],
      title: text("title"),
      summary: text("summary"),
      url: text("url"),
      body: text("body"),
      files: Array.isArray(body.files) ? body.files.map(String) : [],
    },
    version: Number(body.version),
    confirmed: body.confirmed === true,
  };
}

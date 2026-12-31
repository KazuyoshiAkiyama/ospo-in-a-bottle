// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { unsubscribeByToken } from "../blog-mail";

export async function unsubscribe(request: Request) {
  const form = await request.formData().catch(() => null);
  const token = String(form?.get("token") ?? "");
  await unsubscribeByToken(token);
  return new Response(null, { status: 303, headers: { location: `/blog/unsubscribe?token=${encodeURIComponent(token)}`, "cache-control": "no-store" } });
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { unsubscribeByToken } from "@/src/server/blog-mail";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The token from the email is the authority, so there is no sign-in and no origin check. */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const token = String(form?.get("token") ?? "");
  await unsubscribeByToken(token);
  return new Response(null, { status: 303, headers: { location: `/blog/unsubscribe?token=${encodeURIComponent(token)}`, "cache-control": "no-store" } });
}

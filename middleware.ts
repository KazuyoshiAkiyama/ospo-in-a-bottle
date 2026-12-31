// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { NextResponse, type NextRequest } from "next/server";
import { inDisabledModule } from "@/src/server/modules";

export const config = { runtime: "nodejs", matcher: ["/((?!_next/|api/training/upload$).*)"] };

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const path = pathname.toLowerCase();
  if (!inDisabledModule(path) && !/^(\/api)?\/m(\/|$)/.test(path)) return NextResponse.next();
  if (path.startsWith("/api/")) return NextResponse.json({ error: "見つかりません", code: "not_found" }, { status: 404 });
  return NextResponse.rewrite(new URL("/__none", request.url));
}

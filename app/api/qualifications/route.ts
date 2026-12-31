// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { json, withActor } from "@/src/server/http";
import { applyQualification, listQualifications } from "@/src/server/prereview";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => json(await listQualifications(actor)));
}

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    const body = (await request.json().catch(() => null)) as {
      note?: string;
      conflictOfInterest?: boolean;
      claSigningAuthority?: boolean;
      accountUsageConfirmed?: boolean;
      scopes?: unknown;
      accounts?: unknown;
      managerId?: string | null;
    } | null;
    return json(
      await applyQualification({
        actor,
        note: body?.note,
        conflictOfInterest: body?.conflictOfInterest === true,
        claSigningAuthority: body?.claSigningAuthority === true,
        accountUsageConfirmed: body?.accountUsageConfirmed === true,
        scopes: body?.scopes,
        accounts: body?.accounts,
        managerId: body?.managerId,
      }),
    );
  });
}

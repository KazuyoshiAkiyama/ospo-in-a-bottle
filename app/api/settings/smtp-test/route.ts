// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { requireCapability } from "@/src/server/authorize";
import { loadPluginsFile } from "@/src/server/config";
import { AppError } from "@/src/server/errors";
import { json, withActor } from "@/src/server/http";
import { loadSite } from "@/src/server/site";
import { sendSmtpMail, smtpStatus } from "@/src/plugins/notifier/smtp";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withActor(request, async (actor) => {
    requireCapability(actor, "settings.manage", "設定を変更する権限がありません");
    return json(smtpStatus(loadPluginsFile().notifier));
  });
}

export async function POST(request: Request) {
  return withActor(request, async (actor) => {
    requireCapability(actor, "settings.manage", "テストメールを送る権限がありません");
    if (actor.stage === "preview") throw new AppError("プレビューでは変更できません。公開された画面で操作してください。", 403, "preview_readonly");
    const body = (await request.json().catch(() => null)) as { to?: string } | null;
    const to = (body?.to ?? "").trim();
    if (!to.includes("@")) throw new AppError("送信先を入力してください", 400, "validation");
    const name = loadSite().name.en;
    try {
      await sendSmtpMail({
        to,
        subject: `${name} test`,
        text: `This is a test message from ${name}.`,
      });
      return json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : "smtp send failed";
      const secret = process.env.SMTP_PASS ?? "";
      console.error(secret ? message.split(secret).join("[redacted]") : message);
      throw new AppError("テストメールを送れませんでした", 502, "smtp");
    }
  });
}

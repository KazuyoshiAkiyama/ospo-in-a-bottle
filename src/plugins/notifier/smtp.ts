// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import nodemailer from "nodemailer";
import { sql } from "../../server/db";
import type { Notifier, NotifyEvent } from "../types";
import { saveNotification } from "./store";

export type SmtpStatus = {
  notifier: string;
  host: string;
  port: string;
  secure: boolean;
  from: string;
  authConfigured: boolean;
  baseUrl: string;
  ready: boolean;
};

type Recipient = { email: string; name: string };

function env(name: string): string {
  return (process.env[name] ?? "").trim();
}

export function smtpStatus(notifier = "smtp"): SmtpStatus {
  const host = env("SMTP_HOST");
  const port = env("SMTP_PORT") || "587";
  const secure = env("SMTP_SECURE") === "true" || port === "465";
  const from = env("SMTP_FROM");
  return {
    notifier,
    host,
    port,
    secure,
    from,
    authConfigured: Boolean(env("SMTP_USER")),
    baseUrl: env("APP_BASE_URL"),
    ready: Boolean(host && from),
  };
}

function redact(message: string): string {
  const secret = env("SMTP_PASS");
  if (!secret) return message;
  return message.split(secret).join("[redacted]");
}

async function recipientsFor(event: NotifyEvent): Promise<Recipient[]> {
  const found = new Map<string, Recipient>();
  if (event.userId) {
    const rows = await sql<{ email: string; name: string }>(
      "select email, name from users where id = $1 and active = true",
      [event.userId],
    );
    for (const row of rows) found.set(row.email.toLowerCase(), row);
  }
  if (event.role) {
    const rows = await sql<{ email: string; name: string }>(
      `select u.email, u.name from users u
       where u.active = true
         and (
           exists (select 1 from user_roles r where r.user_id = u.id and r.role = $1)
           or (u.role = $1 and not exists (select 1 from user_roles r where r.user_id = u.id))
         )`,
      [event.role],
    );
    for (const row of rows) found.set(row.email.toLowerCase(), row);
  }
  return [...found.values()].filter((row) => row.email.includes("@") && !row.email.endsWith(".invalid"));
}

function bodyText(event: NotifyEvent, baseUrl: string): string {
  const href = event.href?.startsWith("/") && baseUrl ? `${baseUrl.replace(/\/$/, "")}${event.href}` : event.href;
  return [event.body, href ? href : ""].filter(Boolean).join("\n\n");
}

export async function sendSmtpMail(input: { to: string; subject: string; text: string }): Promise<void> {
  const status = smtpStatus();
  if (!status.ready) throw new Error("SMTP is not configured");
  const transport = nodemailer.createTransport({
    host: status.host,
    port: Number(status.port) || 587,
    secure: status.secure,
    auth: status.authConfigured ? { user: env("SMTP_USER"), pass: env("SMTP_PASS") } : undefined,
  });
  await transport.sendMail({
    from: status.from,
    to: input.to,
    subject: input.subject,
    text: input.text,
  });
}

export const smtpNotifier: Notifier = {
  id: "smtp",
  async notify(event: NotifyEvent): Promise<void> {
    await saveNotification(event);
    console.log(`[notify] ${event.title}: ${event.body}`);
    const status = smtpStatus();
    if (!status.ready) {
      console.error("smtp skipped: configuration incomplete");
      return;
    }
    try {
      const recipients = await recipientsFor(event);
      const text = bodyText(event, status.baseUrl);
      for (const recipient of recipients) {
        await sendSmtpMail({ to: recipient.email, subject: event.title, text });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "smtp send failed";
      console.error(redact(message));
    }
  },
};

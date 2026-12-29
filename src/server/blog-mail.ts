// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomBytes, randomUUID } from "node:crypto";
import { assertWritable } from "./applications";
import { appendAudit } from "./audit";
import { requireCapability } from "./authorize";
import { sql, withTransaction } from "./db";
import { featureEnabled, requireFeature } from "./features";
import { markdownToText } from "./markdown";
import { effectiveCapabilities } from "./roles";
import type { Actor } from "./types";
import { loadPluginsFile } from "./config";
import { sendSmtpMail, smtpStatus } from "../plugins/notifier/smtp";

export type BlogMailMessage = {
  to: string;
  subject: string;
  text: string;
  headers?: Record<string, string>;
};

export type BlogMailTransport = {
  send(message: BlogMailMessage): Promise<void>;
};

const smtpTransport: BlogMailTransport = {
  async send(message) {
    await sendSmtpMail({ to: message.to, subject: message.subject, text: message.text });
  },
};

let transportOverride: BlogMailTransport | null = null;

/** Tests use a fake transport so no real email is sent. */
export function setBlogMailTransport(transport: BlogMailTransport | null): void {
  transportOverride = transport;
}

/** Mail can go out only when the notifier is smtp and host and sender are configured. */
export function blogMailConfigured(): boolean {
  if (transportOverride) return true;
  let notifier = "log";
  try {
    notifier = loadPluginsFile().notifier;
  } catch {
    notifier = "log";
  }
  return notifier === "smtp" && smtpStatus().ready;
}

function baseUrl(): string {
  return (process.env.APP_BASE_URL ?? "").trim().replace(/\/$/, "");
}

function newToken(): string {
  return randomBytes(24).toString("base64url");
}

export async function getBlogSubscription(actor: Actor): Promise<{ optedIn: boolean; mailConfigured: boolean }> {
  const rows = await sql<{ opted_in: unknown }>("select opted_in from blog_subscriptions where user_id = $1", [actor.id]);
  const value = rows[0]?.opted_in;
  return { optedIn: value === true || value === 1 || value === "1", mailConfigured: blogMailConfigured() };
}

export async function setBlogSubscription(actor: Actor, optedIn: boolean): Promise<{ optedIn: boolean }> {
  requireFeature("blog");
  assertWritable(actor);
  requireCapability(actor, "blog.subscribe", "ブログのメール配信を設定する権限がありません");
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into blog_subscriptions (user_id, opted_in, token, updated_at) values ($1, $2, $3, now())
       on conflict (user_id) do update set opted_in = excluded.opted_in, updated_at = now()`,
      [actor.id, optedIn ? 1 : 0, newToken()],
    );
    await appendAudit(tx, {
      entityType: "blog_subscription",
      entityId: actor.id,
      actorUserId: actor.id,
      viewerSub: actor.viewerSub,
      action: optedIn ? "opt_in" : "opt_out",
    });
  });
  return { optedIn };
}

/** Unsubscribe link target. The token is secret and single-purpose. */
export async function unsubscribeByToken(token: string): Promise<boolean> {
  if (!featureEnabled("blog")) return false;
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(token)) return false;
  const rows = await sql<{ user_id: string }>("select user_id from blog_subscriptions where token = $1", [token]);
  const userId = rows[0]?.user_id;
  if (!userId) return false;
  await withTransaction(async (tx) => {
    await tx.query("update blog_subscriptions set opted_in = 0, updated_at = now() where user_id = $1", [userId]);
    await appendAudit(tx, { entityType: "blog_subscription", entityId: userId, actorUserId: userId, action: "unsubscribe" });
  });
  return true;
}

export type MailingResult = {
  id: string;
  status: string;
  skipReason: string;
  sent: number;
  failed: number;
  skipped: number;
  pending: number;
  createdAt: string;
  finishedAt: string | null;
};

export async function mailingForArticle(articleId: string): Promise<MailingResult | null> {
  const rows = await sql<{ id: string; status: string; skip_reason: string; created_at: unknown; finished_at: unknown }>(
    "select id, status, skip_reason, created_at, finished_at from blog_mailings where article_id = $1",
    [articleId],
  );
  const row = rows[0];
  if (!row) return null;
  const counts = await sql<{ status: string; n: number }>(
    "select status, count(*) as n from blog_mail_deliveries where mailing_id = $1 group by status",
    [row.id],
  );
  const count = (status: string) => Number(counts.find((item) => item.status === status)?.n ?? 0);
  return {
    id: row.id,
    status: row.status,
    skipReason: row.skip_reason,
    sent: count("sent"),
    failed: count("failed"),
    skipped: count("skipped"),
    pending: count("pending") + count("sending"),
    createdAt: String(row.created_at ?? ""),
    finishedAt: row.finished_at ? String(row.finished_at) : null,
  };
}

function mailText(article: { title: string; summary: string; body_md: string; slug: string; language: string }, token: string): string {
  const ja = article.language !== "en";
  const base = baseUrl();
  const link = base ? `${base}/blog/${article.slug}` : `/blog/${article.slug}`;
  const unsubscribe = base ? `${base}/blog/unsubscribe?token=${token}` : `/blog/unsubscribe?token=${token}`;
  const body = markdownToText(article.body_md);
  const excerpt = body.length > 600 ? `${body.slice(0, 600)}…` : body;
  return [
    article.title,
    "",
    article.summary || excerpt,
    "",
    ja ? `続きを読む: ${link}` : `Read more: ${link}`,
    "",
    "--",
    ja
      ? `このメールは、OSPO in a Bottle のブログ配信を希望された方にお送りしています。\n配信を停止する: ${unsubscribe}`
      : `You receive this email because you opted in to OSPO in a Bottle blog updates.\nUnsubscribe: ${unsubscribe}`,
  ].join("\n");
}

/** Job handler: emails one published blog post to opted-in users, one recipient per message. */
export async function performBlogMailJob(mailingId: string): Promise<void> {
  const mailings = await sql<{ id: string; article_id: string; status: string }>(
    "select id, article_id, status from blog_mailings where id = $1",
    [mailingId],
  );
  const mailing = mailings[0];
  if (!mailing || mailing.status === "done" || mailing.status === "skipped") return;
  const articles = await sql<{ id: string; title: string; summary: string; body_md: string; slug: string; language: string; status: string; kind: string }>(
    "select id, title, summary, body_md, slug, language, status, kind from articles where id = $1",
    [mailing.article_id],
  );
  const article = articles[0];
  const skip = async (reason: string) => {
    await sql("update blog_mailings set status = 'skipped', skip_reason = $2, finished_at = now() where id = $1", [mailing.id, reason]);
  };
  if (!article || article.kind !== "blog" || article.status !== "published") return skip("not_published");
  if (!featureEnabled("blog")) return skip("disabled");
  if (!blogMailConfigured()) return skip("not_configured");

  await sql("update blog_mailings set status = 'sending' where id = $1", [mailing.id]);
  // A delivery left in 'sending' means a previous run stopped mid-send; do not send it again.
  await sql("update blog_mail_deliveries set status = 'failed', error = 'interrupted', updated_at = now() where mailing_id = $1 and status = 'sending'", [
    mailing.id,
  ]);

  const recipients = await sql<{ user_id: string; email: string; token: string }>(
    `select s.user_id, u.email, s.token from blog_subscriptions s
     join users u on u.id = s.user_id
     where s.opted_in = 1 and u.active = true`,
  );
  for (const recipient of recipients) {
    if (!recipient.email.includes("@") || recipient.email.endsWith(".invalid")) continue;
    await sql(
      `insert into blog_mail_deliveries (id, mailing_id, article_id, user_id, status) values ($1, $2, $3, $4, 'pending')
       on conflict (article_id, user_id) do nothing`,
      [randomUUID(), mailing.id, article.id, recipient.user_id],
    );
  }

  const transport = transportOverride ?? smtpTransport;
  const pending = await sql<{ id: string; user_id: string }>(
    "select id, user_id from blog_mail_deliveries where mailing_id = $1 and status = 'pending'",
    [mailing.id],
  );
  for (const delivery of pending) {
    const claimed = await sql<{ id: string }>(
      "update blog_mail_deliveries set status = 'sending', updated_at = now() where id = $1 and status = 'pending' returning id",
      [delivery.id],
    );
    if (!claimed[0]) continue;
    const current = await sql<{ email: string; token: string; opted_in: unknown }>(
      `select u.email, s.token, s.opted_in from users u join blog_subscriptions s on s.user_id = u.id where u.id = $1`,
      [delivery.user_id],
    );
    const person = current[0];
    const optedIn = person && (person.opted_in === true || person.opted_in === 1 || person.opted_in === "1");
    const held = await effectiveCapabilities({ query: sql }, delivery.user_id);
    if (!person || !optedIn || !held.has("blog.read")) {
      await sql("update blog_mail_deliveries set status = 'skipped', error = 'opted_out', updated_at = now() where id = $1", [delivery.id]);
      continue;
    }
    try {
      await transport.send({
        to: person.email,
        subject: article.language === "en" ? `[Blog] ${article.title}` : `【ブログ】${article.title}`,
        text: mailText(article, person.token),
      });
      await sql("update blog_mail_deliveries set status = 'sent', error = '', updated_at = now() where id = $1", [delivery.id]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "send failed";
      await sql("update blog_mail_deliveries set status = 'failed', error = $2, updated_at = now() where id = $1", [delivery.id, message.slice(0, 300)]);
    }
  }
  await sql("update blog_mailings set status = 'done', finished_at = now() where id = $1", [mailing.id]);
}

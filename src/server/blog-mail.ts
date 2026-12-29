// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomBytes, randomUUID } from "node:crypto";
import { assertWritable } from "./applications";
import { appendAudit } from "./audit";
import { requireCapability } from "./authorize";
import { sql, withTransaction, type Queryable } from "./db";
import { featureEnabled, requireFeature } from "./features";
import { enqueueJob } from "./jobs";
import { markdownToText } from "./markdown";
import { effectiveCapabilities } from "./roles";
import type { Actor } from "./types";
import { loadPluginsFile } from "./config";
import { sendSmtpMail, smtpStatus } from "../plugins/notifier/smtp";
import type { MailingView } from "../shared/content-model";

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

/** The app stopped while it sent this message. It may have arrived. */
const INTERRUPTED = "interrupted";

let transportOverride: BlogMailTransport | null = null;

export function setBlogMailTransportForTests(transport: BlogMailTransport | null): void {
  transportOverride = transport;
}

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

async function subscriberByToken(token: string): Promise<{ user_id: string; opted_in: unknown } | null> {
  if (!featureEnabled("blog")) return null;
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(token)) return null;
  const rows = await sql<{ user_id: string; opted_in: unknown }>("select user_id, opted_in from blog_subscriptions where token = $1", [token]);
  return rows[0] ?? null;
}

export async function subscriptionByToken(token: string): Promise<"subscribed" | "stopped" | null> {
  const subscriber = await subscriberByToken(token);
  if (!subscriber) return null;
  return Number(subscriber.opted_in) === 1 ? "subscribed" : "stopped";
}

export async function unsubscribeByToken(token: string): Promise<boolean> {
  const userId = (await subscriberByToken(token))?.user_id;
  if (!userId) return false;
  await withTransaction(async (tx) => {
    await tx.query("update blog_subscriptions set opted_in = 0, updated_at = now() where user_id = $1", [userId]);
    await appendAudit(tx, { entityType: "blog_subscription", entityId: userId, actorUserId: userId, action: "unsubscribe" });
  });
  return true;
}

export type MailingResult = MailingView & {
  id: string;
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
    `select case when status = 'failed' and error = $2 then 'uncertain' else status end as status, count(*) as n
     from blog_mail_deliveries where mailing_id = $1 group by 1`,
    [row.id, INTERRUPTED],
  );
  const count = (status: string) => Number(counts.find((item) => item.status === status)?.n ?? 0);
  const resendable = row.status !== "skipped" && (row.status !== "done" || count("failed") > 0) && !(await hasOpenJob({ query: sql }, row.id));
  return {
    id: row.id,
    status: row.status,
    skipReason: row.skip_reason,
    sent: count("sent"),
    failed: count("failed"),
    uncertain: count("uncertain"),
    resendable,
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

async function hasOpenJob(db: Queryable, mailingId: string): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    "select id from jobs where kind = 'blog-mail' and payload->>'mailingId' = $1 and status in ('queued', 'running') limit 1",
    [mailingId],
  );
  return rows.length > 0;
}

/**
 * Queues the first delivery of an article, or the rest of one that failed or stopped. Returns null when nothing is left to send.
 * People whose delivery was interrupted may have the message already, so they are left out.
 */
export async function queueMailing(tx: Queryable, articleId: string, actorId: string): Promise<string | null> {
  const mailing = (await tx.query<{ id: string; status: string }>("select id, status from blog_mailings where article_id = $1", [articleId]))[0];
  const id = mailing?.id ?? randomUUID();
  if (!mailing) {
    await tx.query("insert into blog_mailings (id, article_id, requested_by, status) values ($1, $2, $3, 'queued')", [id, articleId, actorId]);
  } else {
    if (await hasOpenJob(tx, id)) return null;
    const again = await tx.query<{ id: string }>(
      `update blog_mail_deliveries set status = 'pending', error = '', updated_at = now()
       where mailing_id = $1 and status = 'failed' and error <> $2 returning id`,
      [id, INTERRUPTED],
    );
    if (mailing.status === "done" && again.length === 0) return null;
    await tx.query("update blog_mailings set requested_by = $2, status = 'queued', skip_reason = '', finished_at = null where id = $1", [id, actorId]);
  }
  await enqueueJob("blog-mail", { mailingId: id }, tx);
  return id;
}

/** The recipients are the subscribers at the first delivery. A later one does not add people. */
async function startMailing(mailingId: string, articleId: string): Promise<void> {
  await withTransaction(async (tx) => {
    await tx.query("update blog_mailings set status = 'sending' where id = $1", [mailingId]);
    await tx.query("update blog_mail_deliveries set status = 'failed', error = $2, updated_at = now() where mailing_id = $1 and status = 'sending'", [
      mailingId,
      INTERRUPTED,
    ]);
    const existing = await tx.query<{ id: string }>("select id from blog_mail_deliveries where mailing_id = $1 limit 1", [mailingId]);
    if (existing[0]) return;
    const subscribers = await tx.query<{ user_id: string; email: string }>(
      `select s.user_id, u.email from blog_subscriptions s
       join users u on u.id = s.user_id
       where s.opted_in = 1 and u.active = true`,
    );
    for (const { user_id, email } of subscribers) {
      if (!email.includes("@") || email.endsWith(".invalid")) continue;
      await tx.query("insert into blog_mail_deliveries (id, mailing_id, article_id, user_id, status) values ($1, $2, $3, $4, 'pending')", [
        randomUUID(),
        mailingId,
        articleId,
        user_id,
      ]);
    }
  });
}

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

  await startMailing(mailing.id, article.id);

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
    } catch (error) {
      const message = error instanceof Error ? error.message : "send failed";
      await sql("update blog_mail_deliveries set status = 'failed', error = $2, updated_at = now() where id = $1", [delivery.id, message.slice(0, 300)]);
      continue;
    }
    await sql("update blog_mail_deliveries set status = 'sent', error = '', updated_at = now() where id = $1", [delivery.id]);
  }
  await sql("update blog_mailings set status = 'done', finished_at = now() where id = $1", [mailing.id]);
}

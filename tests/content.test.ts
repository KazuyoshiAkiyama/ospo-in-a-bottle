// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import {
  createArticleDraft,
  deleteArticleDraft,
  getArticle,
  getArticleBySlug,
  listArticles,
  listPublicationRequests,
  publishArticle,
  queueBlogMailing,
  requestPublication,
  returnArticle,
  unpublishArticle,
  updateArticle,
  type ArticleKind,
} from "../src/server/articles";
import {
  getBlogSubscription,
  mailingForArticle,
  setBlogMailTransportForTests,
  setBlogSubscription,
  subscriptionByToken,
  unsubscribeByToken,
  type BlogMailMessage,
} from "../src/server/blog-mail";
import { sql } from "../src/server/db";
import { runDueJobs } from "../src/server/jobs";
import { listNotices } from "../src/server/notices";
import { DEMO_USERS } from "../src/server/users";
import { POST as unsubscribeRoute } from "../app/api/blog/unsubscribe/route";
import type { Actor } from "../src/server/types";
import type { Capability } from "../src/shared/capabilities";
import { actorOf, resetDb } from "./helpers";

let sent: BlogMailMessage[] = [];

beforeEach(async () => {
  await resetDb();
  sent = [];
  setBlogMailTransportForTests({
    async send(message) {
      sent.push(message);
    },
  });
});
afterEach(() => {
  setBlogMailTransportForTests(null);
  delete process.env.OSPO_FEATURES;
});

function without(key: Parameters<typeof actorOf>[0], ...removed: Capability[]): Actor {
  const actor = actorOf(key);
  return { ...actor, capabilities: new Set([...actor.capabilities].filter((item) => !removed.includes(item))) };
}

function only(key: Parameters<typeof actorOf>[0], ...held: Capability[]): Actor {
  return actorOf(key, { capabilities: new Set(held) });
}

async function publishNow(input: { actor: Actor; id: string; sendEmail?: boolean }) {
  const rows = await sql<{ version: number }>("select version from articles where id = $1", [input.id]);
  return publishArticle({ ...input, seenVersion: rows[0]!.version });
}

async function requestNow(input: { actor: Actor; id: string }) {
  const rows = await sql<{ version: number }>("select version from articles where id = $1", [input.id]);
  return requestPublication({ ...input, seenVersion: rows[0]!.version });
}

const refused = { status: 403 };
const hidden = { status: 404 };
const KINDS: ArticleKind[] = ["blog", "library"];

function draft(kind: ArticleKind = "blog", actor: Actor = actorOf("tanaka"), bodyMd = "本文です") {
  return createArticleDraft({ actor, article: { kind, title: "Title", slug: "post", bodyMd } });
}

async function published(kind: ArticleKind = "blog") {
  const { id } = await draft(kind);
  return (await publishNow({ actor: actorOf("sato"), id })).article;
}

async function subscribe(...keys: Parameters<typeof actorOf>[0][]): Promise<void> {
  for (const key of keys) await setBlogSubscription(actorOf(key), true);
}

const recipients = () => sent.map((message) => message.to).sort();

test("下書きは書いた本人と、全体を編集するか公開を決める権限を持つ人だけに見える", async () => {
  for (const kind of KINDS) {
    const { id } = await draft(kind);
    for (const actor of [actorOf("tanaka"), only("suzuki", `${kind}.edit.any`), only("suzuki", `${kind}.publish`)]) {
      assert.equal((await getArticle(actor, id)).id, id);
      assert.equal((await listArticles(actor, { kind, scope: "drafts" })).length, 1);
    }
    for (const actor of [actorOf("suzuki"), without("tanaka", `${kind}.write`)]) {
      await assert.rejects(getArticle(actor, id), hidden);
      await assert.rejects(getArticleBySlug(actor, kind, "post"), hidden);
      assert.equal((await listArticles(actor, { kind, scope: "drafts" })).length, 0);
      assert.equal((await listArticles(actor, { kind })).length, 0);
    }
  }
});

test("公開した記事は、読む権限を持つ人に見える", async () => {
  for (const kind of KINDS) {
    const { id } = await published(kind);
    assert.equal((await getArticle(only("suzuki", `${kind}.read`), id)).id, id);
    await assert.rejects(getArticle(without("suzuki", `${kind}.read`), id), hidden);
    assert.equal((await listArticles(without("suzuki", `${kind}.read`), { kind })).length, 0);
  }
});

test("ブログの権限では読み物を開けず、読み物の権限ではブログを開けない", async () => {
  for (const [mine, other] of [["blog", "library"], ["library", "blog"]] as const) {
    await resetDb();
    const actor = only("suzuki", `${mine}.read`, `${mine}.write`, `${mine}.edit.any`, `${mine}.publish`);
    const open = await published(other);
    const closed = await createArticleDraft({ actor: actorOf("tanaka"), article: { kind: other, title: "Second", bodyMd: "x" } });
    for (const id of [open.id, closed.id]) await assert.rejects(getArticle(actor, id), hidden);
    assert.equal((await listArticles(actor, { kind: other })).length, 0);
    assert.equal((await listArticles(actor, { kind: other, scope: "drafts" })).length, 0);
    await assert.rejects(draft(other, actor), refused);
    await assert.rejects(updateArticle({ actor, id: open.id, version: open.version, article: { title: "x" } }), refused);
    await assert.rejects(unpublishArticle({ actor, id: open.id }), refused);
    await assert.rejects(publishNow({ actor, id: closed.id }), refused);
    await assert.rejects(returnArticle({ actor, id: closed.id }), refused);
  }
});

test("依頼、差し戻し、公開、公開の取り消しを、それぞれの権限を持つ人が行える", async () => {
  for (const kind of KINDS) {
    const { id } = await draft(kind);
    const writer = actorOf("tanaka");
    const publisher = only("sato", `${kind}.publish`);
    const editor = only("suzuki", `${kind}.edit.any`);

    await assert.rejects(requestNow({ actor: actorOf("suzuki"), id }), refused);
    await assert.rejects(requestNow({ actor: without("tanaka", `${kind}.write`), id }), refused);
    assert.equal((await requestNow({ actor: writer, id })).reviewState, "requested");
    assert.equal((await listNotices(actorOf("sato"))).filter((item) => item.href === `/${kind}/post`).length, 1);
    assert.equal((await listNotices(actorOf("suzuki"))).some((item) => item.href === `/${kind}/post`), false);
    assert.deepEqual((await listPublicationRequests(publisher)).map((item) => item.id), [id]);
    assert.deepEqual(await listPublicationRequests(editor), []);

    for (const actor of [writer, editor]) {
      await assert.rejects(returnArticle({ actor, id }), refused);
      await assert.rejects(publishNow({ actor, id }), refused);
    }
    const returned = await returnArticle({ actor: publisher, id, note: "出典を足してください" });
    assert.deepEqual([returned.reviewState, returned.reviewNote], ["returned", "出典を足してください"]);
    assert.equal((await listNotices(writer)).some((item) => item.title === "記事が差し戻されました"), true);

    await requestNow({ actor: writer, id });
    assert.equal((await publishNow({ actor: publisher, id })).article.status, "published");

    const live = await getArticle(writer, id);
    assert.deepEqual([live.canEdit, live.canManageDraft, live.canPublish], [false, false, false]);
    await assert.rejects(updateArticle({ actor: writer, id, version: live.version, article: { title: "x" } }), refused);
    await assert.rejects(unpublishArticle({ actor: writer, id }), refused);
    await assert.rejects(unpublishArticle({ actor: editor, id }), refused);
    await assert.rejects(deleteArticleDraft({ actor: editor, id }), { status: 409 });
    assert.equal((await updateArticle({ actor: editor, id, version: live.version, article: { title: "Fixed" } })).title, "Fixed");

    assert.equal((await unpublishArticle({ actor: publisher, id })).status, "draft");
    await assert.rejects(getArticle(actorOf("suzuki"), id), hidden);
    await assert.rejects(deleteArticleDraft({ actor: actorOf("suzuki"), id }), refused);
    await deleteArticleDraft({ actor: writer, id });
    await assert.rejects(getArticle(writer, id), hidden);
  }
});

test("古い版を元にした保存は断られ、先の保存が残る", async () => {
  const { id, version } = await draft();
  await updateArticle({ actor: actorOf("tanaka"), id, version, article: { title: "First" } });
  await assert.rejects(updateArticle({ actor: actorOf("sato"), id, version, article: { title: "Second" } }), {
    status: 409,
    code: "version_conflict",
  });
  assert.equal((await getArticle(actorOf("tanaka"), id)).title, "First");
});

test("Markdown に書いた HTML からは、スクリプトと危険なリンクが除かれる", async () => {
  const body = [
    "**bold** [ok](https://example.com)",
    "<script>alert(1)</script>",
    '<img src="https://example.com/a.png" onerror="alert(2)">',
    "[md](javascript:alert(3))",
    '<a href="javascript:alert(4)">html</a>',
    '<a href="JaVaScRiPt&#58;alert(5)">encoded</a>',
  ].join("\n\n");
  const { bodyHtml } = await draft("blog", actorOf("tanaka"), body);
  assert.doesNotMatch(bodyHtml, /<script|onerror|javascript|alert\(/i);
  assert.match(bodyHtml, /<strong>bold<\/strong>/);
  assert.match(bodyHtml, /href="https:\/\/example\.com"/);
});

test("メール配信には、公開の権限とは別に配信の権限が必要", async () => {
  await subscribe("suzuki");
  const { id } = await draft();
  const publisher = without("sato", "blog.mail.send");
  await assert.rejects(publishNow({ actor: publisher, id, sendEmail: true }), refused);
  assert.equal((await getArticle(actorOf("tanaka"), id)).status, "draft");
  await publishNow({ actor: publisher, id });
  await assert.rejects(queueBlogMailing({ actor: publisher, id }), refused);
  await runDueJobs();
  assert.equal(sent.length, 0);
  await queueBlogMailing({ actor: only("takahashi", "blog.mail.send"), id });
  await runDueJobs();
  assert.deepEqual(recipients(), [DEMO_USERS.suzuki.email]);
});

test("メールは、配信を希望した利用中の利用者にだけ、記事ごとに一度届く", async () => {
  await subscribe("suzuki", "takahashi", "yamada");
  await setBlogSubscription(actorOf("yamada"), false);
  await sql("update users set active = 0 where id = $1", [DEMO_USERS.takahashi.id]);
  const { id } = await draft();
  await publishNow({ actor: actorOf("sato"), id, sendEmail: true });
  await runDueJobs();
  assert.deepEqual(recipients(), [DEMO_USERS.suzuki.email]);
  assert.equal((await mailingForArticle(id))?.sent, 1);

  await assert.rejects(queueBlogMailing({ actor: actorOf("sato"), id }), { code: "already_sent" });
  await publishNow({ actor: actorOf("sato"), id, sendEmail: true });
  await unpublishArticle({ actor: actorOf("sato"), id });
  await publishNow({ actor: actorOf("sato"), id, sendEmail: true });
  await runDueJobs();
  assert.equal(sent.length, 1);
});

test("ブログを読む権限が無い人には、希望していてもメールが届かない", async () => {
  await subscribe("suzuki");
  const { id } = await published();
  await queueBlogMailing({ actor: actorOf("sato"), id });
  const roles = readFileSync(path.join(process.cwd(), "config", "roles.yaml"), "utf8");
  const dir = mkdtempSync(path.join(tmpdir(), "ospo-roles-"));
  const previous = process.cwd();
  try {
    mkdirSync(path.join(dir, "config"));
    writeFileSync(path.join(dir, "config", "roles.yaml"), roles.replace("  - blog.read\n", ""));
    copyFileSync(path.join(previous, "config", "plugins.yaml"), path.join(dir, "config", "plugins.yaml"));
    process.chdir(dir);
    await runDueJobs();
  } finally {
    process.chdir(previous);
    rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(sent.length, 0);
  assert.equal((await mailingForArticle(id))?.skipped, 1);
});

test("配信の依頼後に公開を取り消した記事は、送られない", async () => {
  await subscribe("suzuki");
  const { id } = await draft();
  await publishNow({ actor: actorOf("sato"), id, sendEmail: true });
  await unpublishArticle({ actor: actorOf("sato"), id });
  await runDueJobs();
  assert.equal(sent.length, 0);
  assert.equal((await mailingForArticle(id))?.status, "skipped");
});

test("送らずに終わった配信は、もう一度依頼でき、送った後は依頼できない", async () => {
  await subscribe("suzuki");
  const { id } = await draft();
  setBlogMailTransportForTests(null);
  await publishNow({ actor: actorOf("sato"), id, sendEmail: true });
  await runDueJobs();
  assert.equal((await mailingForArticle(id))?.skipReason, "not_configured");
  setBlogMailTransportForTests({
    async send(message) {
      sent.push(message);
    },
  });
  await queueBlogMailing({ actor: actorOf("sato"), id });
  await runDueJobs();
  assert.equal(sent.length, 1);
  await assert.rejects(queueBlogMailing({ actor: actorOf("sato"), id }), { code: "already_sent" });
});

test("メールの配信停止リンクを使うと、以後のメールが届かない", async () => {
  await subscribe("suzuki");
  const first = await published();
  await queueBlogMailing({ actor: actorOf("sato"), id: first.id });
  await runDueJobs();
  const token = /\/blog\/unsubscribe\?token=(\S+)/.exec(sent[0]?.text ?? "")?.[1] ?? "";
  assert.equal(await unsubscribeByToken("not-a-real-token-000000"), false);
  assert.equal(await unsubscribeByToken(token), true);
  assert.equal((await getBlogSubscription(actorOf("suzuki"))).optedIn, false);
  const second = await createArticleDraft({ actor: actorOf("tanaka"), article: { kind: "blog", title: "Next", bodyMd: "x" } });
  await publishNow({ actor: actorOf("sato"), id: second.id, sendEmail: true });
  await runDueJobs();
  assert.equal(sent.length, 1);
});

test("配信を受け取る権限が無い人は、設定できない", async () => {
  await assert.rejects(setBlogSubscription(without("suzuki", "blog.subscribe"), true), refused);
  assert.equal((await getBlogSubscription(actorOf("suzuki"))).optedIn, false);
});

test("プレビューでは読めるが、書けない", async () => {
  const { id, version } = await draft();
  const live = await createArticleDraft({ actor: actorOf("tanaka"), article: { kind: "blog", title: "Live", bodyMd: "x" } });
  await publishNow({ actor: actorOf("sato"), id: live.id });
  const writer = actorOf("tanaka", { stage: "preview" });
  const publisher = actorOf("sato", { stage: "preview" });
  assert.equal((await getArticle(writer, id)).id, id);
  const writes: (() => Promise<unknown>)[] = [
    () => draft("library", writer),
    () => updateArticle({ actor: writer, id, version, article: { title: "x" } }),
    () => requestNow({ actor: writer, id }),
    () => deleteArticleDraft({ actor: writer, id }),
    () => returnArticle({ actor: publisher, id }),
    () => publishNow({ actor: publisher, id }),
    () => unpublishArticle({ actor: publisher, id: live.id }),
    () => queueBlogMailing({ actor: publisher, id: live.id }),
    () => setBlogSubscription(writer, true),
  ];
  for (const write of writes) await assert.rejects(write(), { code: "preview_readonly" });
});

test("切った機能の操作は 404 になり、もう一方は使える", async () => {
  for (const [off, on] of [["blog", "library"], ["library", "blog"]] as const) {
    delete process.env.OSPO_FEATURES;
    await resetDb();
    const { id, version } = await draft(off);
    await requestNow({ actor: actorOf("tanaka"), id });
    process.env.OSPO_FEATURES = `${off}=off`;
    const actor = actorOf("yamada");
    const calls: (() => Promise<unknown>)[] = [
      () => listArticles(actor, { kind: off }),
      () => getArticle(actor, id),
      () => getArticleBySlug(actor, off, "post"),
      () => draft(off, actor),
      () => updateArticle({ actor, id, version, article: { title: "x" } }),
      () => requestNow({ actor, id }),
      () => returnArticle({ actor, id }),
      () => publishNow({ actor, id }),
      () => unpublishArticle({ actor, id }),
      () => deleteArticleDraft({ actor, id }),
    ];
    for (const call of calls) await assert.rejects(call(), hidden);
    assert.deepEqual(await listPublicationRequests(actor), []);
    assert.equal((await draft(on, actor)).kind, on);
  }
});

test("ブログを切ると、配信の依頼、設定、停止が使えず、待っているメールも送らない", async () => {
  await subscribe("suzuki");
  const { id } = await published();
  await queueBlogMailing({ actor: actorOf("sato"), id });
  const token = (await sql<{ token: string }>("select token from blog_subscriptions"))[0]!.token;
  process.env.OSPO_FEATURES = "blog=off";
  await assert.rejects(queueBlogMailing({ actor: actorOf("sato"), id }), hidden);
  await assert.rejects(setBlogSubscription(actorOf("suzuki"), false), hidden);
  assert.equal(await unsubscribeByToken(token), false);
  await runDueJobs();
  assert.equal(sent.length, 0);
});

test("公開を決める人が見た版と違う版は、公開できない", async () => {
  for (const kind of KINDS) {
    const { id, version } = await draft(kind);
    await updateArticle({ actor: actorOf("tanaka"), id, version, article: { bodyMd: "差し替えた本文" } });
    await assert.rejects(publishArticle({ actor: actorOf("sato"), id, seenVersion: version }), { code: "version_conflict" });
    assert.equal((await getArticle(actorOf("sato"), id)).status, "draft");
    assert.equal((await publishArticle({ actor: actorOf("sato"), id, seenVersion: version + 1 })).article.status, "published");
  }
});

test("ほかの人が直した後の画面からは、公開を依頼できず、公開済みでも古い画面からは公開できない", async () => {
  const { id, version } = await draft();
  await updateArticle({ actor: actorOf("sato"), id, version, article: { bodyMd: "OSPO が直した本文" } });
  await assert.rejects(requestPublication({ actor: actorOf("tanaka"), id, seenVersion: version }), { code: "version_conflict" });
  assert.equal((await getArticle(actorOf("tanaka"), id)).reviewState, "none");
  await publishArticle({ actor: actorOf("sato"), id, seenVersion: version + 1 });
  await assert.rejects(publishArticle({ actor: actorOf("yamada"), id, seenVersion: version, sendEmail: true }), { code: "version_conflict" });
});

test("公開依頼の後に変わった記事は、変更を確認したときだけ公開できる", async () => {
  const { id, version } = await draft();
  await requestNow({ actor: actorOf("tanaka"), id });
  await updateArticle({ actor: actorOf("tanaka"), id, version, article: { bodyMd: "差し替えた本文" } });
  const publish = { actor: actorOf("sato"), id, seenVersion: version + 1 };
  await assert.rejects(publishArticle(publish), { code: "changed_since_request" });
  assert.equal((await getArticle(actorOf("sato"), id)).status, "draft");
  assert.equal((await publishArticle({ ...publish, confirmChanged: true })).article.status, "published");
});

test("変更した後にもう一度依頼した記事は、確認なしで公開できる", async () => {
  const { id, version } = await draft();
  await requestNow({ actor: actorOf("tanaka"), id });
  await updateArticle({ actor: actorOf("tanaka"), id, version, article: { bodyMd: "差し替えた本文" } });
  await requestNow({ actor: actorOf("tanaka"), id });
  assert.equal((await publishArticle({ actor: actorOf("sato"), id, seenVersion: version + 1 })).article.status, "published");
});

test("配信停止のリンクを開くだけでは止まらず、確認して送ると止まる", async () => {
  await subscribe("suzuki");
  const token = (await sql<{ token: string }>("select token from blog_subscriptions"))[0]!.token;
  const optedIn = async () => (await getBlogSubscription(actorOf("suzuki"))).optedIn;
  const { default: UnsubscribePage } = await import("../app/blog/unsubscribe/page");
  await UnsubscribePage({ searchParams: Promise.resolve({ token }) }).catch(() => null);
  assert.equal(await subscriptionByToken(token), "subscribed");
  assert.equal(await optedIn(), true);

  const send = (value: string) =>
    unsubscribeRoute(new Request("http://portal.test/api/blog/unsubscribe", { method: "POST", body: new URLSearchParams({ token: value }) }));
  await send("not-a-real-token-000000");
  assert.equal(await optedIn(), true);
  const response = await send(token);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), `/blog/unsubscribe?token=${token}`);
  assert.equal(await optedIn(), false);
  assert.equal(await subscriptionByToken(token), "stopped");
  assert.equal(await subscriptionByToken("not-a-real-token-000000"), null);
});

function failFor(...addresses: string[]) {
  setBlogMailTransportForTests({
    async send(message) {
      if (addresses.includes(message.to)) throw new Error("mailbox unavailable");
      sent.push(message);
    },
  });
}

test("送信に失敗した人にだけ、もう一度送れる", async () => {
  await subscribe("suzuki", "takahashi");
  failFor(DEMO_USERS.suzuki.email);
  const { id } = await published();
  await queueBlogMailing({ actor: actorOf("sato"), id });
  await runDueJobs();
  assert.deepEqual(recipients(), [DEMO_USERS.takahashi.email]);
  const failed = await mailingForArticle(id);
  assert.deepEqual([failed?.sent, failed?.failed, failed?.resendable], [1, 1, true]);

  await subscribe("yamada");
  failFor();
  await queueBlogMailing({ actor: actorOf("sato"), id });
  await runDueJobs();
  assert.deepEqual(recipients(), [DEMO_USERS.suzuki.email, DEMO_USERS.takahashi.email].sort());
  const done = await mailingForArticle(id);
  assert.deepEqual([done?.status, done?.sent, done?.failed, done?.resendable], ["done", 2, 0, false]);
  await assert.rejects(queueBlogMailing({ actor: actorOf("sato"), id }), { code: "already_sent" });
});

test("失敗した後に配信を止めた人には、送り直しても届かない", async () => {
  await subscribe("suzuki");
  failFor(DEMO_USERS.suzuki.email);
  const { id } = await published();
  await queueBlogMailing({ actor: actorOf("sato"), id });
  await runDueJobs();
  await setBlogSubscription(actorOf("suzuki"), false);
  failFor();
  await queueBlogMailing({ actor: actorOf("sato"), id });
  await runDueJobs();
  assert.equal(sent.length, 0);
});

test("送信の途中で止まった配信は、届いたか分からない人を除いて再開できる", async () => {
  await subscribe("suzuki", "takahashi");
  failFor(DEMO_USERS.suzuki.email, DEMO_USERS.takahashi.email);
  const { id } = await published();
  await queueBlogMailing({ actor: actorOf("sato"), id });
  await runDueJobs();
  await sql("update blog_mailings set status = 'sending', finished_at = null");
  await sql("update blog_mail_deliveries set status = 'sending', error = '' where user_id = $1", [DEMO_USERS.suzuki.id]);
  await sql("update blog_mail_deliveries set status = 'pending', error = '' where user_id = $1", [DEMO_USERS.takahashi.id]);
  await sql("update jobs set status = 'failed' where kind = 'blog-mail'");
  failFor();
  await queueBlogMailing({ actor: actorOf("sato"), id });
  await assert.rejects(queueBlogMailing({ actor: actorOf("sato"), id }), { code: "already_sent" });
  await runDueJobs();
  assert.deepEqual(recipients(), [DEMO_USERS.takahashi.email]);
  const mailing = await mailingForArticle(id);
  assert.deepEqual([mailing?.status, mailing?.possiblySent, mailing?.resendable], ["done", 1, false]);
});

test("前の配信の処理が遅れて終わっても、送り直しは失われない", async () => {
  await subscribe("suzuki", "takahashi");
  const { id } = await published();
  let resent = false;
  setBlogMailTransportForTests({
    async send(message) {
      if (message.to === DEMO_USERS.suzuki.email || resent) {
        if (!resent) throw new Error("mailbox unavailable");
        sent.push(message);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
      await sql("update jobs set status = 'done' where kind = 'blog-mail'");
      await queueBlogMailing({ actor: actorOf("sato"), id });
      resent = true;
      sent.push(message);
    },
  });
  await queueBlogMailing({ actor: actorOf("sato"), id });
  await runDueJobs();
  await runDueJobs();
  assert.deepEqual(recipients(), [DEMO_USERS.suzuki.email, DEMO_USERS.takahashi.email]);
});

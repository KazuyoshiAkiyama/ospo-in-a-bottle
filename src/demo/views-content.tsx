"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ContentEditor, type EditorTransport } from "@/modules/_articles/components/content-editor";
import { ContentArticleView, ContentListView, type ContentScope } from "@/modules/_articles/components/content-views";
import { Icon } from "@/components/icons";
import { messages, translateError } from "@/src/shared/messages";
import { articlePermissions, changedSinceRequest, type ContentKind, type MailingView } from "@/modules/_articles/model";
import { demoArticleHref, demoEditHref, useDemoContent, type ContentActionInput } from "./content-store";
import { PersonName } from "@/components/person-name";
import { demoQualified, useDemo } from "./store";

export function DemoContentListView({ kind }: { kind: ContentKind }) {
  const { locale, actor, state } = useDemo();
  const content = useDemoContent();
  const allDrafts = content.allDrafts(kind);
  const params = useSearchParams();
  const scopeParam = params.get("scope");
  const scope: ContentScope = scopeParam === "mine" ? "mine" : scopeParam === "drafts" && allDrafts ? "drafts" : "published";
  const query = {
    q: params.get("q") ?? "",
    category: params.get("category") ?? "",
    tag: params.get("tag") ?? "",
    language: params.get("lang") ?? "",
    scope,
  };
  const items = content.list(kind, query);
  return (
    <ContentListView
      kind={kind}
      locale={locale}
      items={items}
      tags={content.tags(kind, scope)}
      query={query}
      allDrafts={allDrafts}
      canWrite={actor.capabilities.has(`${kind}.write`)}
      qualified={demoQualified(state)}
      linkFor={(item) => demoArticleHref(item)}
      newHref={`/${kind}/new`}
    />
  );
}

function useSlug(slug?: string): string {
  const params = useSearchParams();
  return slug ?? params.get("slug") ?? "";
}

function DemoActions({ id, kind }: { id: string; kind: ContentKind }) {
  const router = useRouter();
  const { locale } = useDemo();
  const content = useDemoContent();
  const m = messages(locale);
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const article = content.content.articles.find((item) => item.id === id);
  if (!article) return null;
  const { canPublish, canMail, canManageDraft } = articlePermissions(content.actor.capabilities, content.actor.id, article);
  const draft = article.status === "draft";
  const run = (action: string, extra: ContentActionInput = {}) => {
    const result = content.act(id, action, extra);
    if (!result.ok) setMessage(translateError(result.error ?? m.actionFailed, locale));
    else setMessage("");
    if (action === "delete" && result.ok) router.push(`/${kind}`);
  };
  const changed = changedSinceRequest(article);
  const canRequest = canManageDraft && (article.reviewState !== "requested" || changed);
  const publish = () => {
    if (changed && !window.confirm(m.contentChangedConfirm)) return;
    run("publish", { version: article.version, confirmChanged: changed });
  };
  if (!canPublish && !canMail && !canManageDraft) return null;
  return (
    <>
      {canPublish && draft ? (
        canMail ? (
          <span className="content-publish-group" role="group" aria-label={m.contentPublish}>
            <button className="btn primary" type="button" disabled title={m.contentMailNotConfigured}>
              <Icon name="publish" />
              {m.contentPublishAndMail}
            </button>
            <button className="btn" type="button" onClick={() => publish()}>
              {m.contentPublish}
            </button>
          </span>
        ) : (
          <button className="btn primary" type="button" onClick={() => publish()}>
            <Icon name="publish" />
            {m.contentPublish}
          </button>
        )
      ) : null}
      {canRequest ? (
        <button className="btn primary" type="button" onClick={() => run("request", { version: article.version })}>
          {m.contentRequestPublish}
        </button>
      ) : null}
      {canPublish && draft && article.reviewState === "requested" ? (
        <span className="content-return">
          <input aria-label={m.contentReturnNote} placeholder={m.contentReturnNote} value={note} onChange={(event) => setNote(event.target.value)} />
          <button className="btn" type="button" onClick={() => run("return", { note })}>
            <Icon name="sendBack" />
            {m.contentReturn}
          </button>
        </span>
      ) : null}
      {canPublish && !draft ? (
        <button className="btn" type="button" onClick={() => run("unpublish")}>
          {m.contentUnpublish}
        </button>
      ) : null}
      {canManageDraft ? (
        <button
          className="btn danger"
          type="button"
          onClick={() => {
            if (window.confirm(m.contentDeleteConfirm)) run("delete");
          }}
        >
          {m.contentDelete}
        </button>
      ) : null}
      {canMail ? <p className="muted content-mail-note">{m.contentMailNotConfigured}</p> : null}
      {message ? <p className="error">{message}</p> : null}
    </>
  );
}

function DemoMailingPanel({ mailing }: { mailing: MailingView | null }) {
  const { locale } = useDemo();
  const m = messages(locale);
  if (!mailing) return null;
  return (
    <section className="card content-mailing" aria-label={m.contentMailTitle}>
      <h2>
        <Icon name="publish" /> {m.contentMailTitle}
      </h2>
      <p className="content-badges">
        <span className="content-badge draft">{m.contentMailSkipped}</span>
      </p>
      <p className="muted">{m.contentMailReasonNotConfigured}</p>
    </section>
  );
}

export function DemoContentArticleView({ kind, slug }: { kind: ContentKind; slug?: string }) {
  const { locale, state } = useDemo();
  const content = useDemoContent();
  const resolved = useSlug(slug);
  const m = messages(locale);
  const article = content.find(kind, resolved);
  if (!article) return <p className="muted">{content.ready ? m.contentEmpty : ""}</p>;
  const mailing = article.canMail ? content.mailingFor(article.id) : null;
  return (
    <ContentArticleView
      locale={locale}
      article={article}
      qualified={demoQualified(state)}
      editHref={demoEditHref(article)}
      actions={<DemoActions id={article.id} kind={kind} />}
      mailPanel={article.canMail ? <DemoMailingPanel mailing={mailing} /> : null}
    />
  );
}

function useTransport() {
  const content = useDemoContent();
  const transport = useMemo<EditorTransport>(
    () => ({
      async create(input) {
        const result = content.create(input);
        return { ok: result.ok, status: result.status, error: result.error, id: result.article?.id, article: result.article };
      },
      async update(id, input) {
        const result = content.update(id, input);
        return { ok: result.ok, status: result.status, error: result.error, id, article: result.article };
      },
    }),
    [content],
  );
  return { content, transport };
}

export function DemoContentNewView({ kind }: { kind: ContentKind }) {
  const { content, transport } = useTransport();
  return (
    <ContentEditor
      kind={kind}
      staff={content.actor.capabilities.has(`${kind}.publish`)}
      transport={transport}
      requestPublish={async (id, version) => content.act(id, "request", { version })}
      hrefFor={(article) => demoArticleHref(article)}
      cancelHref={`/${kind}`}
    />
  );
}

export function DemoContentEditView({ kind }: { kind: ContentKind }) {
  const { locale } = useDemo();
  const { content, transport } = useTransport();
  const slug = useSlug();
  const m = messages(locale);
  const article = content.find(kind, slug);
  if (!article) return <p className="muted">{content.ready ? m.contentEmpty : ""}</p>;
  if (!article.canEdit) return <p>{m.forbiddenView}</p>;
  return (
    <ContentEditor
      kind={kind}
      article={article}
      staff={content.actor.capabilities.has(`${kind}.publish`)}
      transport={transport}
      requestPublish={async (id, version) => content.act(id, "request", { version })}
      hrefFor={(target) => demoArticleHref(target)}
      cancelHref={demoArticleHref(article)}
    />
  );
}

export function DemoBlogSubscription() {
  const { locale } = useDemo();
  const content = useDemoContent();
  const m = messages(locale);
  const on = content.optedIn;
  return (
    <section className="card content-subscription" style={{ marginTop: 16, maxWidth: 560 }}>
      <div className="content-sub-row">
        <span className="heading-row">
          <Icon name="publish" />
          <strong>{m.contentMailOptIn}</strong>
        </span>
        <button type="button" role="switch" aria-checked={on} aria-label={m.contentMailOptIn} className="switch" onClick={() => content.setOptIn(!on)}>
          <span className="switch-knob" />
        </button>
      </div>
      <p className="muted">{m.contentMailOptInTip}</p>
      <p className="muted">{m.contentMailNotConfigured}</p>
    </section>
  );
}

export function DemoContentHome() {
  const { locale, state } = useDemo();
  const content = useDemoContent();
  const m = messages(locale);
  const latestBlog = content.list("blog", { scope: "published" }).slice(0, 3);
  const libraryPicks = content.list("library", { scope: "published" }).slice(0, 3);
  return (
    <>
      {content.requests.length > 0 ? (
        <section className="card content-requests" style={{ marginTop: 20 }} aria-label={m.contentRequestsTitle}>
          <h2>
            {m.contentRequestsTitle}
            <span className="count">{content.requests.length}</span>
          </h2>
          {content.requests.map((item) => (
            <Link key={item.id} className="notice" href={demoArticleHref(item)}>
              <strong>{item.title}</strong>
              <span>
                {item.kind === "blog" ? m.navBlog : m.navLibrary} · <PersonName name={item.authorName} qualified={demoQualified(state).has(item.authorId)} locale={locale} />
              </span>
            </Link>
          ))}
        </section>
      ) : null}
      <div className="grid-2 content-home" style={{ marginTop: 24 }}>
        <section className="card">
          <div className="heading-row content-home-head">
            <h2>{m.contentLatestBlog}</h2>
            {content.actor.capabilities.has("blog.write") ? (
              <Link href="/blog/new" className="btn content-write-small">
                {m.contentWrite}
              </Link>
            ) : null}
            <Link href="/blog" className="content-see-all">
              {m.contentSeeAll} ›
            </Link>
          </div>
          {latestBlog.map((item) => (
            <Link key={item.id} className="notice" href={demoArticleHref(item)}>
              <strong>{item.title}</strong>
              <span>{item.summary}</span>
            </Link>
          ))}
        </section>
        <section className="card">
          <div className="heading-row content-home-head">
            <h2>{m.contentLibraryPicks}</h2>
            <Link href="/library" className="content-see-all">
              {m.contentSeeAll} ›
            </Link>
          </div>
          {libraryPicks.map((item) => (
            <Link key={item.id} className="notice" href={demoArticleHref(item)}>
              <strong>{item.title}</strong>
              <span>{item.summary}</span>
            </Link>
          ))}
        </section>
      </div>
    </>
  );
}

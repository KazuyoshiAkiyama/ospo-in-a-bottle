"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { InfoTip } from "@/components/info-tip";
import { MarkdownEditor, type MarkdownEditorHandle } from "@/components/markdown-editor";
import { useLocale, useMessages } from "@/components/locale";
import { translateError } from "@/src/shared/messages";
import { CONTENT_CATEGORIES, slugifyTitle, type ContentArticle, type ContentKind } from "@/src/shared/content-model";

export type EditorSaveResult = {
  ok: boolean;
  status?: number;
  error?: string;
  href?: string;
  id?: string;
  article?: { kind: ContentKind; slug: string; version: number };
};

export type EditorTransport = {
  create: (input: Record<string, unknown>) => Promise<EditorSaveResult>;
  update: (id: string, input: Record<string, unknown>) => Promise<EditorSaveResult>;
};

async function call(url: string, method: string, body: unknown): Promise<EditorSaveResult & { article?: ContentArticle }> {
  const response = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const payload = (await response.json().catch(() => ({}))) as { error?: string; article?: ContentArticle };
  return { ok: response.ok, status: response.status, error: payload.error, article: payload.article };
}

export const apiEditorTransport: EditorTransport = {
  async create(input) {
    const result = await call("/api/articles", "POST", input);
    const article = result.article;
    return { ...result, article: article ? { kind: article.kind, slug: article.slug, version: article.version } : undefined, id: article?.id, href: article ? `/${article.kind}/${encodeURIComponent(article.slug)}` : undefined };
  },
  async update(id, input) {
    const result = await call(`/api/articles/${id}`, "PATCH", input);
    const article = result.article;
    return { ...result, article: article ? { kind: article.kind, slug: article.slug, version: article.version } : undefined, id, href: article ? `/${article.kind}/${encodeURIComponent(article.slug)}` : undefined };
  },
};

export function ContentEditor({
  kind,
  article,
  staff,
  transport = apiEditorTransport,
  cancelHref,
  requestPublish,
  hrefFor,
}: {
  kind: ContentKind;
  article?: ContentArticle;
  staff: boolean;
  transport?: EditorTransport;
  cancelHref?: string;
  requestPublish?: (id: string, version: number) => Promise<{ ok: boolean; error?: string }>;
  hrefFor?: (article: { kind: ContentKind; slug: string }) => string;
}) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const editor = useRef<MarkdownEditorHandle>(null);
  const [title, setTitle] = useState(article?.title ?? "");
  const [slug, setSlug] = useState(article?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(article));
  const [summary, setSummary] = useState(article?.summary ?? "");
  const [tags, setTags] = useState(article?.tags.join(", ") ?? "");
  const [category, setCategory] = useState(article?.category || "guides");
  const [language, setLanguage] = useState<"ja" | "en">(article?.language ?? (locale === "en" ? "en" : "ja"));
  const [message, setMessage] = useState("");
  const [conflict, setConflict] = useState(false);
  const [pending, setPending] = useState(false);
  const version = useRef(article?.version ?? 1);
  let savedArticle: { kind: ContentKind; slug: string } | null = null;

  async function save(after: "view" | "request") {
    setPending(true);
    setMessage("");
    setConflict(false);
    const bodyMd = editor.current?.getMarkdown() ?? article?.bodyMd ?? "";
    const input = { kind, category, language, title, slug, summary, tags, bodyMd };
    const result = article ? await transport.update(article.id, { ...input, version: version.current }) : await transport.create(input);
    savedArticle = result.article ?? (result.href ? { kind, slug: decodeURIComponent(result.href.split("/").pop() ?? "") } : null);
    if (!result.ok) {
      setPending(false);
      if (result.status === 409 && /先に保存|saved first|version/i.test(result.error ?? "") ) setConflict(true);
      else if (result.status === 409 && article) setConflict(true);
      setMessage(translateError(result.error ?? m.saveFailed, locale));
      return;
    }
    if (after === "request" && result.id && result.article && requestPublish) {
      const requested = await requestPublish(result.id, result.article.version);
      if (!requested.ok) {
        setPending(false);
        setMessage(translateError(requested.error ?? m.actionFailed, locale));
        const target = hrefFor && savedArticle ? hrefFor(savedArticle) : result.href;
        if (target) router.push(target);
        return;
      }
    } else if (after === "request" && result.id) {
      const requested = await fetch(`/api/articles/${result.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "request", version: result.article?.version }),
      });
      if (!requested.ok) {
        const payload = (await requested.json().catch(() => ({}))) as { error?: string };
        setPending(false);
        setMessage(translateError(payload.error ?? m.actionFailed, locale));
        return;
      }
    }
    setPending(false);
    const target = hrefFor && savedArticle ? hrefFor(savedArticle) : result.href;
    if (target) router.push(target);
    router.refresh();
  }

  const slugLocked = Boolean(article && article.status === "published" && !staff);

  return (
    <form
      className="content-editor"
      onSubmit={(event) => {
        event.preventDefault();
        void save("view");
      }}
    >
      <div className="page-head">
        <div className="heading-row">
          <h1>
            {article ? m.contentEdit : m.contentWrite}: {kind === "blog" ? m.navBlog : m.navLibrary}
          </h1>
          <InfoTip text={m.contentEditorTip} />
        </div>
      </div>
      <div className="card content-fields">
        <div className="field grow">
          <label htmlFor="contentTitle">{m.contentTitle}</label>
          <input
            id="contentTitle"
            value={title}
            required
            maxLength={160}
            onChange={(event) => {
              setTitle(event.target.value);
              if (!slugTouched) setSlug(slugifyTitle(event.target.value));
            }}
          />
        </div>
        <div className="content-field-row">
          {kind === "library" ? (
            <div className="field">
              <label htmlFor="contentCategory">{m.contentCategory}</label>
              <select id="contentCategory" value={category} onChange={(event) => setCategory(event.target.value)}>
                {CONTENT_CATEGORIES.map((item) => (
                  <option key={item} value={item}>
                    {item === "case-study" ? m.catCaseStudy : item === "licenses" ? m.catLicenses : m.catGuides}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="field">
            <span className="content-label" id="contentLanguageLabel">
              {m.contentLanguage}
            </span>
            <div className="content-lang" role="group" aria-labelledby="contentLanguageLabel">
              {(["ja", "en"] as const).map((lang) => (
                <button key={lang} type="button" aria-pressed={language === lang} onClick={() => setLanguage(lang)}>
                  {lang.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="field grow">
            <label htmlFor="contentTags">{m.contentTags}</label>
            <input id="contentTags" value={tags} onChange={(event) => setTags(event.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="contentSummary">{m.contentSummary}</label>
          <textarea id="contentSummary" rows={2} value={summary} maxLength={400} onChange={(event) => setSummary(event.target.value)} />
        </div>
        <details className="content-advanced">
          <summary>{m.contentSlug}</summary>
          <div className="field">
            <label className="sr-only" htmlFor="contentSlug">
              {m.contentSlug}
            </label>
            <input
              id="contentSlug"
              value={slug}
              disabled={slugLocked}
              onChange={(event) => {
                setSlugTouched(true);
                setSlug(event.target.value);
              }}
            />
          </div>
        </details>
      </div>
      <div className="field content-body-field">
        <span className="content-label">{m.contentBody}</span>
        <MarkdownEditor ref={editor} initialMarkdown={article?.bodyMd ?? ""} placeholder={m.contentBodyPlaceholder} label={m.contentBody} locale={locale} />
      </div>
      {conflict ? (
        <p className="banner">
          {m.contentConflict}{" "}
          <button className="btn" type="button" onClick={() => window.location.reload()}>
            {m.contentReload}
          </button>
        </p>
      ) : message ? (
        <p className="error">{message}</p>
      ) : null}
      <div className="content-editor-bar">
        <button className="btn primary" type="submit" disabled={pending}>
          {article ? m.contentSave : m.contentSaveDraft}
        </button>
        {!staff && (!article || article.status === "draft") ? (
          <button className="btn" type="button" disabled={pending} onClick={() => void save("request")}>
            {m.contentRequestPublish}
          </button>
        ) : null}
        <a className="btn" href={cancelHref ?? (article ? `/${article.kind}/${encodeURIComponent(article.slug)}` : `/${kind}`)}>
          {m.contentBack}
        </a>
      </div>
    </form>
  );
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { formatDate } from "@/src/shared/format";
import { messages, type Messages } from "@/src/shared/messages";
import type { Locale } from "@/src/shared/locale";
import { CONTENT_CATEGORIES, contentHref, type ContentArticle, type ContentCard, type ContentKind } from "@/src/shared/content-model";

export type ContentScope = "published" | "mine" | "drafts";

export type ContentQuery = {
  q?: string;
  category?: string;
  tag?: string;
  language?: string;
  scope?: ContentScope;
};

export function categoryLabelOf(category: string, m: Messages): string {
  if (category === "case-study") return m.catCaseStudy;
  if (category === "licenses") return m.catLicenses;
  if (category === "guides") return m.catGuides;
  return category;
}

export function matchesQuery(item: ContentCard, query: ContentQuery): boolean {
  const keyword = query.q?.trim().toLowerCase();
  if (keyword) {
    const haystack = `${item.title}\n${item.summary}\n${item.tags.join(" ")}\n${"bodyMd" in item ? String((item as { bodyMd?: string }).bodyMd ?? "") : ""}`.toLowerCase();
    if (!haystack.includes(keyword)) return false;
  }
  if (query.category && item.category !== query.category) return false;
  if (query.tag && !item.tags.includes(query.tag)) return false;
  if ((query.language === "ja" || query.language === "en") && item.language !== query.language) return false;
  return true;
}

function listHref(kind: ContentKind, query: ContentQuery, patch: Partial<ContentQuery>, basePath = ""): string {
  const next = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.category) params.set("category", next.category);
  if (next.tag) params.set("tag", next.tag);
  if (next.language) params.set("lang", next.language);
  if (next.scope && next.scope !== "published") params.set("scope", next.scope);
  const text = params.toString();
  return `${basePath}/${kind}${text ? `?${text}` : ""}`;
}

export function ContentStatus({ item, m }: { item: ContentCard; m: Messages }) {
  return (
    <span className="content-badges">
      {item.status === "draft" ? <span className="content-badge draft">{m.contentStatusDraft}</span> : null}
      {item.status === "draft" && item.reviewState === "requested" ? <span className="content-badge requested">{m.contentRequested}</span> : null}
      {item.status === "draft" && item.reviewState === "returned" ? <span className="content-badge returned">{m.contentReturned}</span> : null}
      {item.example ? <span className="content-badge example">{m.contentExample}</span> : null}
      <span className="content-badge lang">{item.language.toUpperCase()}</span>
    </span>
  );
}

export function ContentListView({
  kind,
  locale,
  items,
  tags,
  query,
  staff,
  basePath = "",
  linkFor,
  newHref,
}: {
  kind: ContentKind;
  locale: Locale;
  items: ContentCard[];
  tags: { tag: string; count: number }[];
  query: ContentQuery;
  staff: boolean;
  basePath?: string;
  linkFor?: (item: ContentCard) => string;
  newHref?: string;
}) {
  const m = messages(locale);
  const scope = query.scope ?? "published";
  const href = (item: ContentCard) => (linkFor ? linkFor(item) : `${basePath}${contentHref(kind, item.slug)}`);
  return (
    <div className="content-page">
      <div className="page-head">
        <div className="heading-row">
          <h1>{kind === "blog" ? m.navBlog : m.navLibrary}</h1>
          <InfoTip text={m.contentReviewTip} />
        </div>
        <Link className="btn primary content-write" href={newHref ?? `${basePath}/${kind}/new`}>
          <Icon name="notes" />
          {m.contentWrite}
        </Link>
      </div>

      <div className="content-scopes" role="tablist" aria-label={m.status}>
        <Link role="tab" aria-selected={scope === "published"} href={listHref(kind, query, { scope: "published" }, basePath)}>
          {m.contentStatusPublished}
        </Link>
        <Link role="tab" aria-selected={scope === "mine"} href={listHref(kind, query, { scope: "mine" }, basePath)}>
          {m.contentMine}
        </Link>
        {staff ? (
          <Link role="tab" aria-selected={scope === "drafts"} href={listHref(kind, query, { scope: "drafts" }, basePath)}>
            {m.contentDrafts}
          </Link>
        ) : null}
      </div>

      <form className="content-filters" method="get" action={`${basePath}/${kind}`} role="search">
        {scope !== "published" ? <input type="hidden" name="scope" value={scope} /> : null}
        {query.category ? <input type="hidden" name="category" value={query.category} /> : null}
        {query.tag ? <input type="hidden" name="tag" value={query.tag} /> : null}
        <label className="content-search">
          <span className="sr-only">{m.contentSearch}</span>
          <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
            <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <circle cx="11" cy="11" r="6" />
              <path d="m20 20-4.2-4.2" />
            </g>
          </svg>
          <input type="search" name="q" defaultValue={query.q ?? ""} placeholder={m.contentSearchPlaceholder} />
        </label>
        <div className="content-lang" role="group" aria-label={m.contentLanguage}>
          {(["", "ja", "en"] as const).map((lang) => (
            <Link
              key={lang || "all"}
              href={listHref(kind, query, { language: lang }, basePath)}
              aria-pressed={(query.language ?? "") === lang}
            >
              {lang === "" ? m.contentAll : lang.toUpperCase()}
            </Link>
          ))}
        </div>
        <button className="btn content-search-btn" type="submit">
          {m.contentSearch}
        </button>
      </form>

      {kind === "library" ? (
        <nav className="content-chips" aria-label={m.contentCategory}>
          <Link className="content-chip" aria-current={!query.category ? "true" : undefined} href={listHref(kind, query, { category: "" }, basePath)}>
            {m.contentAll}
          </Link>
          {CONTENT_CATEGORIES.map((category) => (
            <Link
              key={category}
              className="content-chip"
              aria-current={query.category === category ? "true" : undefined}
              href={listHref(kind, query, { category }, basePath)}
            >
              {categoryLabelOf(category, m)}
            </Link>
          ))}
        </nav>
      ) : null}

      {tags.length > 0 ? (
        <nav className="content-chips tags" aria-label={m.contentTag}>
          {query.tag ? (
            <Link className="content-chip" href={listHref(kind, query, { tag: "" }, basePath)}>
              #{query.tag} ×
            </Link>
          ) : (
            tags.slice(0, 14).map(({ tag, count }) => (
              <Link key={tag} className="content-chip" href={listHref(kind, query, { tag }, basePath)}>
                #{tag} <small>{count}</small>
              </Link>
            ))
          )}
        </nav>
      ) : null}

      {items.length === 0 ? (
        <p className="muted content-empty">{scope === "published" && kind === "blog" && !query.q ? m.contentBlogEmpty : m.contentEmpty}</p>
      ) : (
        <ul className={`content-cards ${kind}`}>
          {items.map((item) => (
            <li key={item.id}>
              <Link className="content-card" href={href(item)}>
                <span className="content-card-top">
                  {kind === "library" ? <span className="content-cat">{categoryLabelOf(item.category, m)}</span> : null}
                  <ContentStatus item={item} m={m} />
                </span>
                <strong>{item.title}</strong>
                {item.summary ? <span className="content-summary">{item.summary}</span> : null}
                <span className="content-meta">
                  <span>{item.authorName}</span>
                  <time dateTime={item.publishedAt ?? item.updatedAt}>{formatDate(item.publishedAt ?? item.updatedAt)}</time>
                  {item.tags.slice(0, 3).map((tag) => (
                    <span key={tag} className="content-tag">
                      #{tag}
                    </span>
                  ))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ContentArticleView({
  locale,
  article,
  actions,
  mailPanel,
  basePath = "",
  editHref,
}: {
  locale: Locale;
  article: ContentArticle;
  actions?: ReactNode;
  mailPanel?: ReactNode;
  basePath?: string;
  editHref?: string;
}) {
  const m = messages(locale);
  const kind = article.kind;
  return (
    <article className="content-article">
      <p className="content-back">
        <Link href={`${basePath}/${kind}`}>‹ {kind === "blog" ? m.navBlog : m.navLibrary}</Link>
      </p>
      <header className="content-article-head">
        <span className="content-card-top">
          {kind === "library" ? (
            <Link className="content-cat" href={`${basePath}/library?category=${article.category}`}>
              {categoryLabelOf(article.category, m)}
            </Link>
          ) : null}
          <ContentStatus item={article} m={m} />
        </span>
        <h1>{article.title}</h1>
        {article.summary ? <p className="lede">{article.summary}</p> : null}
        <p className="content-meta">
          <span>
            {m.contentBy}: {article.authorName}
          </span>
          <time dateTime={article.publishedAt ?? article.updatedAt}>{formatDate(article.publishedAt ?? article.updatedAt)}</time>
        </p>
        {article.tags.length > 0 ? (
          <p className="content-chips">
            {article.tags.map((tag) => (
              <Link key={tag} className="content-chip" href={`${basePath}/${kind}?tag=${encodeURIComponent(tag)}`}>
                #{tag}
              </Link>
            ))}
          </p>
        ) : null}
      </header>
      {article.example ? <p className="banner content-example">{m.contentExampleNote}</p> : null}
      {article.status === "draft" && article.reviewState === "returned" && article.reviewNote ? (
        <p className="banner">
          {m.contentReturned}: {article.reviewNote}
        </p>
      ) : null}
      <div className="article-body" dangerouslySetInnerHTML={{ __html: article.bodyHtml }} />
      {kind === "library" && article.category === "licenses" ? <p className="muted content-legal">{m.contentLegalNote}</p> : null}
      {actions || (article.canEdit && editHref !== "") ? (
        <div className="content-actions card">
          {article.canEdit ? (
            <Link className="btn" href={editHref ?? `${basePath}/${kind}/${encodeURIComponent(article.slug)}/edit`}>
              {m.contentEdit}
            </Link>
          ) : null}
          {actions}
        </div>
      ) : null}
      {mailPanel}
    </article>
  );
}

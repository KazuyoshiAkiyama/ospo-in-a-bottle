"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { InfoTip } from "@/components/info-tip";
import { useLocale, useMessages } from "@/components/locale";
import { CommunityMarkdown } from "@/components/community-markdown";
import { translateError } from "@/src/shared/messages";
import type { CommunityAccess } from "@/src/shared/community-access";
import type {
  CommunityPerson,
  CommunityPostView,
  CommunityReaction,
  CommunityTag,
  CommunityThread,
  CommunityThreadSummary,
  CommunityTimeline,
} from "@/src/server/community";

export type CommunityBackend = {
  access: CommunityAccess;
  threadHref: (id: string) => string;
  timelineHref: (query: { tag?: string; q?: string; page?: number }) => string;
  list: (query: { tag?: string; q?: string; page?: number }) => Promise<CommunityTimeline>;
  thread: (id: string, peek?: boolean) => Promise<CommunityThread>;
  create: (body: string, tags: string[]) => Promise<{ threadId: string }>;
  reply: (threadId: string, body: string, replyToId: string | null) => Promise<unknown>;
  edit: (postId: string, body: string, tags?: string[]) => Promise<unknown>;
  remove: (postId: string) => Promise<unknown>;
  react: (postId: string, kind: string) => Promise<unknown>;
  mute: (threadId: string, muted: boolean) => Promise<unknown>;
  moderate: (postId: string, action: string) => Promise<unknown>;
  report: (postId: string, reason: string) => Promise<unknown>;
};

export const COMMUNITY_TAG_IDS: CommunityTag[] = ["question", "introduction", "event", "release", "help"];
const REACTIONS: { kind: CommunityReaction; glyph: string }[] = [
  { kind: "like", glyph: "👍" },
  { kind: "thanks", glyph: "🙏" },
  { kind: "celebrate", glyph: "🎉" },
  { kind: "idea", glyph: "💡" },
];
const POLL_MS = 8000;

import { GlyphIcon, type Glyph } from "@/components/community-glyphs";

function useCopy() {
  const m = useMessages() as unknown as Record<string, unknown>;
  return m;
}

function s(m: Record<string, unknown>, key: string): string {
  const value = m[key];
  return typeof value === "string" ? value : key;
}

function Time({ iso }: { iso: string }) {
  const locale = useLocale();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const absolute = new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en-US", {
    timeZone: "Asia/Tokyo",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
  return (
    <time dateTime={iso} title={absolute} suppressHydrationWarning>
      {mounted ? relativeTime(iso, locale) : absolute}
    </time>
  );
}

function relativeTime(iso: string, locale: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60000);
  const rtf = new Intl.RelativeTimeFormat(locale === "ja" ? "ja" : "en", { numeric: "auto" });
  if (Math.abs(minutes) < 1) return rtf.format(0, "minute");
  if (Math.abs(minutes) < 60) return rtf.format(-minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return rtf.format(-hours, "hour");
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 30) return rtf.format(-days, "day");
  return new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en-US", { timeZone: "Asia/Tokyo", month: "short", day: "numeric" }).format(new Date(iso));
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function Avatar({ name, small }: { name: string; small?: boolean }) {
  const hue = [...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 360;
  return (
    <span className={small ? "cm-avatar small" : "cm-avatar"} style={{ ["--cm-hue" as string]: String(hue) }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

function errorText(error: unknown, locale: "ja" | "en", fallback: string): string {
  const message = error instanceof Error ? error.message : "";
  return translateError(message || fallback, locale);
}

class ApiError extends Error {}

async function guard<T>(promise: Promise<T>): Promise<T> {
  return promise;
}

function TagChips({
  tags,
  selected,
  onToggle,
  label,
}: {
  tags?: CommunityTag[];
  selected: string[];
  onToggle?: (tag: string) => void;
  label: (tag: string) => string;
}) {
  const list = tags ?? COMMUNITY_TAG_IDS;
  return (
    <div className="cm-tags">
      {list.map((tag) =>
        onToggle ? (
          <button key={tag} type="button" className={"cm-tag tag-" + tag} aria-pressed={selected.includes(tag)} onClick={() => onToggle(tag)}>
            {label(tag)}
          </button>
        ) : (
          <span key={tag} className={"cm-tag tag-" + tag}>
            {label(tag)}
          </span>
        ),
      )}
    </div>
  );
}

function Composer({
  people,
  placeholder,
  submitLabel,
  withTags,
  maxLength,
  autoFocus,
  initial,
  initialTags,
  onSubmit,
  onCancel,
  compact,
}: {
  people: CommunityPerson[];
  placeholder: string;
  submitLabel: string;
  withTags?: boolean;
  maxLength: number;
  autoFocus?: boolean;
  initial?: string;
  initialTags?: string[];
  onSubmit: (body: string, tags: string[]) => Promise<void>;
  onCancel?: () => void;
  compact?: boolean;
}) {
  const m = useCopy();
  const locale = useLocale();
  const [body, setBody] = useState(initial ?? "");
  const [tags, setTags] = useState<string[]>(initialTags ?? []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const tagLabel = (tag: string) => s(m, "cmTag_" + tag);

  const suggestions = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return people.filter((p) => p.handle.includes(q) || p.name.toLowerCase().includes(q)).slice(0, 6);
  }, [mentionQuery, people]);

  function updateMention(value: string, caret: number) {
    const before = value.slice(0, caret);
    const match = /(^|[\s(])@([A-Za-z0-9._-]*)$/.exec(before);
    setMentionQuery(match ? match[2] : null);
  }

  function pickMention(person: CommunityPerson) {
    const el = ref.current;
    const caret = el?.selectionStart ?? body.length;
    const before = body.slice(0, caret).replace(/@([A-Za-z0-9._-]*)$/, "@" + person.handle + " ");
    const next = before + body.slice(caret);
    setBody(next);
    setMentionQuery(null);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(before.length, before.length);
    });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!body.trim() || pending) return;
    setPending(true);
    setError("");
    try {
      await onSubmit(body, tags);
      setBody("");
      setTags([]);
    } catch (err) {
      setError(errorText(err, locale, s(m, "cmFailed")));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={compact ? "cm-composer compact" : "cm-composer"} onSubmit={submit}>
      <div className="cm-composer-input">
        <textarea
          ref={ref}
          value={body}
          rows={compact ? 2 : 3}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-label={placeholder}
          autoFocus={autoFocus}
          onChange={(event) => {
            setBody(event.target.value);
            updateMention(event.target.value, event.target.selectionStart ?? event.target.value.length);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setMentionQuery(null);
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void submit(event);
          }}
        />
        {suggestions.length > 0 ? (
          <ul className="cm-mentions" role="listbox" aria-label={s(m, "cmMention")}>
            {suggestions.map((person) => (
              <li key={person.id}>
                <button type="button" onClick={() => pickMention(person)}>
                  <Avatar name={person.name} small />
                  <span>{person.name}</span>
                  <small>@{person.handle}</small>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="cm-composer-bar">
        {withTags ? (
          <TagChips
            selected={tags}
            label={tagLabel}
            onToggle={(tag) => setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : prev.length < 3 ? [...prev, tag] : prev))}
          />
        ) : (
          <span />
        )}
        <div className="cm-composer-actions">
          <span className={body.length > maxLength - 100 ? "cm-count warn" : "cm-count"}>
            {body.length}/{maxLength}
          </span>
          <InfoTip text={s(m, "cmMarkdownTip")} />
          {onCancel ? (
            <button type="button" className="btn" onClick={onCancel}>
              {s(m, "cancel")}
            </button>
          ) : null}
          <button type="submit" className="btn primary cm-send" disabled={pending || !body.trim()} aria-label={submitLabel} title={submitLabel}>
            <GlyphIcon name="send" />
            <span>{submitLabel}</span>
          </button>
        </div>
      </div>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function IconButton({
  icon,
  label,
  onClick,
  active,
  danger,
  href,
}: {
  icon: Glyph;
  label: string;
  onClick?: () => void;
  active?: boolean;
  danger?: boolean;
  href?: string;
}) {
  const className = ["cm-icon-btn", active ? "active" : "", danger ? "danger" : ""].filter(Boolean).join(" ");
  if (href) {
    return (
      <Link className={className} href={href} aria-label={label} title={label}>
        <GlyphIcon name={icon} />
      </Link>
    );
  }
  return (
    <button type="button" className={className} onClick={onClick} aria-label={label} title={label} aria-pressed={active}>
      <GlyphIcon name={icon} />
    </button>
  );
}

type PostActions = {
  onReact: (post: CommunityPostView, kind: string) => void;
  onEdit: (post: CommunityPostView) => void;
  onDelete: (post: CommunityPostView) => void;
  onReport: (post: CommunityPostView) => void;
  onModerate: (post: CommunityPostView, action: string) => void;
  onReplyTo?: (post: CommunityPostView) => void;
  locked: boolean;
};

function PostCard({
  post,
  people,
  actions,
  access,
  root,
  thread,
  children,
}: {
  post: CommunityPostView;
  people: CommunityPerson[];
  actions: PostActions;
  access: CommunityAccess;
  root?: boolean;
  thread?: CommunityThreadSummary;
  children?: ReactNode;
}) {
  const m = useCopy();
  const locale = useLocale();
  const gone = post.deleted || (post.hidden && !access.moderate);
  return (
    <article id={"post-" + post.id} className={["cm-post", root ? "root" : "reply", post.hidden ? "hidden" : "", post.deleted ? "deleted" : ""].filter(Boolean).join(" ")}>
      <Avatar name={post.author.name} small={!root} />
      <div className="cm-post-main">
        <header className="cm-post-head">
          <strong>{post.author.name}</strong>
          <Time iso={post.createdAt} />
          {post.editedAt && !gone ? <span className="cm-edited">{s(m, "cmEdited")}</span> : null}
          {post.replyTo && !root ? (
            <span className="cm-replyto">
              <GlyphIcon name="reply" />
              {post.replyTo.name}
            </span>
          ) : null}
          {thread?.pinned && root ? (
            <span className="cm-flag pin" title={s(m, "cmPinned")}>
              <GlyphIcon name="pin" />
              <span className="sr-only">{s(m, "cmPinned")}</span>
            </span>
          ) : null}
          {thread?.locked && root ? (
            <span className="cm-flag lock" title={s(m, "cmLocked")}>
              <GlyphIcon name="lock" />
              <span className="sr-only">{s(m, "cmLocked")}</span>
            </span>
          ) : null}
          {post.hidden ? <span className="badge cm-hidden-badge">{s(m, "cmHidden")}</span> : null}
          {access.readReports && post.reportCount > 0 ? (
            <span className="badge cm-report-badge" title={s(m, "cmReports")}>
              <GlyphIcon name="flag" />
              {post.reportCount}
            </span>
          ) : null}
        </header>
        {gone ? (
          <p className="cm-gone">{post.deleted ? s(m, "cmDeleted") : s(m, "cmHiddenByModerator")}</p>
        ) : (
          <CommunityMarkdown source={post.body} mentions={people} />
        )}
        {root && post.tags.length > 0 && !gone ? <TagChips tags={post.tags} selected={[]} label={(tag) => s(m, "cmTag_" + tag)} /> : null}
        {!gone ? (
          <div className="cm-reactions" role="group" aria-label={s(m, "cmReactions")}>
            {REACTIONS.map(({ kind, glyph }) => {
              const entry = post.reactions.find((item) => item.kind === kind);
              const count = entry?.count ?? 0;
              return (
                <button
                  key={kind}
                  type="button"
                  className={entry?.mine ? "cm-reaction mine" : "cm-reaction"}
                  aria-pressed={Boolean(entry?.mine)}
                  aria-label={s(m, "cmReact_" + kind)}
                  title={s(m, "cmReact_" + kind)}
                  disabled={!access.react || post.hidden}
                  onClick={() => actions.onReact(post, kind)}
                >
                  <span aria-hidden="true">{glyph}</span>
                  {count > 0 ? <span className="cm-reaction-count">{count}</span> : null}
                </button>
              );
            })}
            <span className="cm-spacer" />
            {actions.onReplyTo && access.post && !actions.locked ? (
              <IconButton icon="reply" label={s(m, "cmReply")} onClick={() => actions.onReplyTo?.(post)} />
            ) : null}
            {post.canEdit && (!actions.locked || access.moderate) ? <IconButton icon="edit" label={s(m, "cmEdit")} onClick={() => actions.onEdit(post)} /> : null}
            {post.canDelete ? <IconButton icon="trash" label={s(m, "cmDelete")} danger onClick={() => actions.onDelete(post)} /> : null}
            {!post.mine && !post.hidden && access.report ? <IconButton icon="flag" label={s(m, "cmReport")} onClick={() => actions.onReport(post)} /> : null}
            {access.moderate ? (
              <IconButton
                icon={post.hidden ? "eye" : "eyeOff"}
                label={post.hidden ? s(m, "cmRestore") : s(m, "cmHide")}
                onClick={() => actions.onModerate(post, post.hidden ? "restore" : "hide")}
              />
            ) : null}
          </div>
        ) : null}
        {children}
      </div>
    </article>
  );
}

function Pager({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  const m = useCopy();
  if (pages <= 1) return null;
  return (
    <nav className="cm-pager" aria-label={s(m, "cmPages")}>
      {page > 1 ? (
        <Link className="btn" href={href(page - 1)} aria-label={s(m, "cmPrev")}>
          ‹
        </Link>
      ) : (
        <span className="btn" aria-disabled="true">
          ‹
        </span>
      )}
      <span>
        {page} / {pages}
      </span>
      {page < pages ? (
        <Link className="btn" href={href(page + 1)} aria-label={s(m, "cmNext")}>
          ›
        </Link>
      ) : (
        <span className="btn" aria-disabled="true">
          ›
        </span>
      )}
    </nav>
  );
}

function useDialogState<T>() {
  const [value, setValue] = useState<T | null>(null);
  return [value, setValue] as const;
}

function ConfirmDialog({
  title,
  confirmLabel,
  danger,
  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: (text: string) => void;
  onCancel: () => void;
  children?: (text: string, setText: (value: string) => void) => ReactNode;
}) {
  const m = useCopy();
  const [text, setText] = useState("");
  return (
    <div className="cm-dialog-backdrop" role="presentation" onClick={onCancel}>
      <div className="cm-dialog" role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <h2>{title}</h2>
        {children ? children(text, setText) : null}
        <div className="cm-dialog-actions">
          <button type="button" className="btn" onClick={onCancel}>
            {s(m, "cancel")}
          </button>
          <button type="button" className={danger ? "btn danger" : "btn primary"} onClick={() => onConfirm(text)}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function CommunityTimelineView({
  backend,
  initial,
  query,
}: {
  backend: CommunityBackend;
  initial: CommunityTimeline;
  query: { tag?: string; q?: string; page?: number };
}) {
  const m = useCopy();
  const locale = useLocale();
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [search, setSearch] = useState(query.q ?? "");
  const [fresh, setFresh] = useState(0);
  const known = useRef(new Set(initial.items.map((item) => item.id + item.lastActivityAt)));
  const access = backend.access;
  const people = data.people;

  useEffect(() => {
    setData(initial);
    known.current = new Set(initial.items.map((item) => item.id + item.lastActivityAt));
    setFresh(0);
  }, [initial]);

  const reload = useCallback(async () => {
    const next = await backend.list(query);
    setData(next);
    known.current = new Set(next.items.map((item) => item.id + item.lastActivityAt));
    setFresh(0);
  }, [backend, query]);

  useEffect(() => {
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await backend.list(query);
        const unseen = next.items.filter((item) => !known.current.has(item.id + item.lastActivityAt)).length;
        if ((query.page ?? 1) === 1) {
          setData(next);
          known.current = new Set(next.items.map((item) => item.id + item.lastActivityAt));
        } else if (unseen > 0) {
          setFresh(unseen);
        } else {
          setData((prev) => ({ ...prev, unreadThreads: next.unreadThreads }));
        }
      } catch {
        /* keep showing the last timeline */
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [backend, query]);

  const tagLabel = (tag: string) => s(m, "cmTag_" + tag);

  function go(next: { tag?: string; q?: string; page?: number }) {
    router.push(backend.timelineHref(next));
  }

  return (
    <div className="cm-page">
      <div className="heading-row cm-head">
        <h1>
          <GlyphIcon name="chat" /> {s(m, "cmTitle")}
        </h1>
        <InfoTip text={s(m, "cmTip")} />
      </div>
      <div className="cm-layout">
        <aside className="cm-side" aria-label={s(m, "cmFilter")}>
          <form
            className="cm-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              go({ tag: query.tag, q: search.trim() || undefined });
            }}
          >
            <GlyphIcon name="search" />
            <input
              type="search"
              value={search}
              placeholder={s(m, "cmSearch")}
              aria-label={s(m, "cmSearch")}
              onChange={(event) => setSearch(event.target.value)}
            />
          </form>
          <div className="cm-filter-tags">
            <button type="button" className="cm-tag" aria-pressed={!query.tag} onClick={() => go({ q: query.q })}>
              {s(m, "cmAll")}
            </button>
            {COMMUNITY_TAG_IDS.map((tag) => (
              <button
                key={tag}
                type="button"
                className={"cm-tag tag-" + tag}
                aria-pressed={query.tag === tag}
                onClick={() => go({ tag: query.tag === tag ? undefined : tag, q: query.q })}
              >
                {tagLabel(tag)}
              </button>
            ))}
          </div>
          {data.unreadThreads > 0 ? (
            <p className="cm-unread-summary">
              <span className="cm-dot" /> {s(m, "cmUnread")}: {data.unreadThreads}
            </p>
          ) : null}
        </aside>
        <div className="cm-main">
          {access.post ? <Composer
            people={people}
            placeholder={s(m, "cmPlaceholder")}
            submitLabel={s(m, "cmPost")}
            withTags
            maxLength={2000}
            onSubmit={async (body, tags) => {
              await backend.create(body, tags);
              if (query.tag || query.q || (query.page ?? 1) > 1) go({});
              else await reload();
            }}
          /> : null}
          {fresh > 0 ? (
            <button type="button" className="cm-fresh" onClick={() => go({ tag: query.tag, q: query.q })}>
              {s(m, "cmNewActivity")}
            </button>
          ) : null}
          {data.items.length === 0 ? <p className="muted cm-empty">{s(m, "cmEmpty")}</p> : null}
          <ol className="cm-timeline">
            {data.items.map((item) => (
              <li key={item.id} className={item.unread ? "unread" : undefined}>
                <Link className="cm-card" href={backend.threadHref(item.id)}>
                  <Avatar name={item.author.name} />
                  <div className="cm-card-main">
                    <div className="cm-card-head">
                      {item.unread ? <span className="cm-dot" aria-label={s(m, "cmUnread")} /> : null}
                      <strong>{item.author.name}</strong>
                      <Time iso={item.lastActivityAt} />
                      {item.pinned ? (
                        <span className="cm-flag pin" title={s(m, "cmPinned")}>
                          <GlyphIcon name="pin" />
                        </span>
                      ) : null}
                      {item.locked ? (
                        <span className="cm-flag lock" title={s(m, "cmLocked")}>
                          <GlyphIcon name="lock" />
                        </span>
                      ) : null}
                      {item.muted ? (
                        <span className="cm-flag" title={s(m, "cmMuted")}>
                          <GlyphIcon name="bellOff" />
                        </span>
                      ) : null}
                      {item.hidden ? <span className="badge cm-hidden-badge">{s(m, "cmHidden")}</span> : null}
                      {access.readReports && item.reportCount > 0 ? (
                        <span className="badge cm-report-badge">
                          <GlyphIcon name="flag" />
                          {item.reportCount}
                        </span>
                      ) : null}
                    </div>
                    {item.deleted ? (
                      <p className="cm-gone">{s(m, "cmDeleted")}</p>
                    ) : (
                      <div className="cm-clamp">
                        <CommunityMarkdown source={item.body} mentions={people} />
                      </div>
                    )}
                    <div className="cm-card-foot">
                      {item.tags.map((tag) => (
                        <span key={tag} className={"cm-tag small tag-" + tag}>
                          {tagLabel(tag)}
                        </span>
                      ))}
                      <span className="cm-spacer" />
                      {item.reactions.filter((r) => r.count > 0).map((r) => (
                        <span key={r.kind} className="cm-mini-reaction">
                          {REACTIONS.find((x) => x.kind === r.kind)?.glyph} {r.count}
                        </span>
                      ))}
                      <span className="cm-reply-count" title={s(m, "cmReplies")}>
                        <GlyphIcon name="chat" />
                        {item.replyCount}
                      </span>
                      {item.participants.length > 0 ? (
                        <span className="cm-participants">
                          {item.participants.map((p) => (
                            <Avatar key={p.id} name={p.name} small />
                          ))}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ol>
          <Pager page={data.page} pages={data.pages} href={(page) => backend.timelineHref({ tag: query.tag, q: query.q, page })} />
        </div>
      </div>
    </div>
  );
}

export function CommunityThreadView({ backend, initial }: { backend: CommunityBackend; initial: CommunityThread }) {
  const m = useCopy();
  const locale = useLocale();
  const router = useRouter();
  const [thread, setThread] = useState(initial);
  const [people, setPeople] = useState<CommunityPerson[]>([]);
  const [editing, setEditing] = useState<CommunityPostView | null>(null);
  const [replyTo, setReplyTo] = useState<CommunityPostView | null>(null);
  const [deleting, setDeleting] = useDialogState<CommunityPostView>();
  const [reporting, setReporting] = useDialogState<CommunityPostView>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const access = backend.access;
  const rootId = thread.root.id;

  useEffect(() => setThread(initial), [initial]);

  useEffect(() => {
    backend
      .list({})
      .then((timeline) => setPeople(timeline.people))
      .catch(() => undefined);
  }, [backend]);

  const refresh = useCallback(
    async (peek = false) => {
      try {
        setThread(await backend.thread(rootId, peek));
      } catch (err) {
        setError(errorText(err, locale, s(m, "cmFailed")));
      }
    },
    [backend, rootId, locale, m],
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh(false);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith("#post-")) document.getElementById(hash.slice(1))?.scrollIntoView({ block: "center" });
  }, []);

  async function run(action: () => Promise<unknown>) {
    setError("");
    try {
      await action();
      await refresh(false);
    } catch (err) {
      setError(errorText(err, locale, s(m, "cmFailed")));
    }
  }

  const actions: PostActions = {
    locked: thread.root.locked,
    onReact: (post, kind) => void run(() => backend.react(post.id, kind)),
    onEdit: (post) => setEditing(post),
    onDelete: (post) => setDeleting(post),
    onReport: (post) => setReporting(post),
    onModerate: (post, action) => void run(() => backend.moderate(post.id, action)),
    onReplyTo: (post) => {
      setReplyTo(post);
      document.getElementById("cm-reply-box")?.scrollIntoView({ block: "center", behavior: "smooth" });
    },
  };

  const root = thread.root;

  return (
    <div className="cm-page cm-thread-page">
      <div className="cm-thread-bar">
        <Link className="cm-icon-btn" href={backend.timelineHref({})} aria-label={s(m, "cmBack")} title={s(m, "cmBack")}>
          <GlyphIcon name="back" />
        </Link>
        <h1>{s(m, "cmThread")}</h1>
        <InfoTip text={s(m, "cmThreadTip")} />
        <span className="cm-spacer" />
        <IconButton
          icon="link"
          label={s(m, "cmCopyLink")}
          onClick={() => {
            const url = window.location.origin + (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + backend.threadHref(root.id).replace(/\/$/, "") ;
            navigator.clipboard?.writeText(url).then(
              () => setNotice(s(m, "cmLinkCopied")),
              () => undefined,
            );
          }}
        />
        <IconButton
          icon={root.muted ? "bellOff" : "bell"}
          label={root.muted ? s(m, "cmUnmute") : s(m, "cmMute")}
          active={root.muted}
          onClick={() => void run(() => backend.mute(root.id, !root.muted))}
        />
        {access.moderate ? (
          <>
            <IconButton
              icon="pin"
              label={root.pinned ? s(m, "cmUnpin") : s(m, "cmPin")}
              active={root.pinned}
              onClick={() => void run(() => backend.moderate(root.id, root.pinned ? "unpin" : "pin"))}
            />
            <IconButton
              icon={root.locked ? "unlock" : "lock"}
              label={root.locked ? s(m, "cmUnlock") : s(m, "cmLock")}
              active={root.locked}
              onClick={() => void run(() => backend.moderate(root.id, root.locked ? "unlock" : "lock"))}
            />
          </>
        ) : null}
      </div>
      {notice ? (
        <p className="cm-notice" role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <section className="cm-thread">
        {editing?.id === root.id ? (
          <Composer
            people={people}
            placeholder={s(m, "cmPlaceholder")}
            submitLabel={s(m, "save")}
            withTags
            maxLength={2000}
            autoFocus
            initial={root.body}
            initialTags={root.tags}
            onCancel={() => setEditing(null)}
            onSubmit={async (body, tags) => {
              await backend.edit(root.id, body, tags);
              setEditing(null);
              await refresh(false);
            }}
          />
        ) : (
          <PostCard post={root} people={people} actions={actions} access={access} root thread={root} />
        )}
        <ol className="cm-replies" aria-label={s(m, "cmReplies")}>
          {thread.replies.map((reply) => (
            <li key={reply.id}>
              {editing?.id === reply.id ? (
                <Composer
                  people={people}
                  placeholder={s(m, "cmReplyPlaceholder")}
                  submitLabel={s(m, "save")}
                  maxLength={2000}
                  autoFocus
                  initial={reply.body}
                  compact
                  onCancel={() => setEditing(null)}
                  onSubmit={async (body) => {
                    await backend.edit(reply.id, body);
                    setEditing(null);
                    await refresh(false);
                  }}
                />
              ) : (
                <PostCard post={reply} people={people} actions={{ ...actions, onReplyTo: reply.deleted ? undefined : actions.onReplyTo }} access={access} />
              )}
            </li>
          ))}
        </ol>
        <div id="cm-reply-box" className="cm-reply-box">
          {!access.post && !root.locked ? null : root.locked ? (
            <p className="cm-locked-note">
              <GlyphIcon name="lock" /> {s(m, "cmLockedNote")}
            </p>
          ) : root.deleted ? (
            <p className="cm-locked-note">{s(m, "cmDeleted")}</p>
          ) : (
            <>
              {replyTo ? (
                <p className="cm-replying">
                  <GlyphIcon name="reply" /> {replyTo.author.name}
                  <button type="button" className="cm-icon-btn" aria-label={s(m, "cancel")} onClick={() => setReplyTo(null)}>
                    ×
                  </button>
                </p>
              ) : null}
              <Composer
                people={people}
                placeholder={s(m, "cmReplyPlaceholder")}
                submitLabel={s(m, "cmReply")}
                maxLength={2000}
                compact
                onSubmit={async (body) => {
                  await backend.reply(root.id, body, replyTo?.id ?? null);
                  setReplyTo(null);
                  await refresh(false);
                }}
              />
            </>
          )}
        </div>
      </section>
      {deleting ? (
        <ConfirmDialog
          title={s(m, "cmDeleteConfirm")}
          confirmLabel={s(m, "cmDelete")}
          danger
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            const target = deleting;
            setDeleting(null);
            void run(async () => {
              await backend.remove(target.id);
              if (target.id === root.id) router.push(backend.timelineHref({}));
            });
          }}
        />
      ) : null}
      {reporting ? (
        <ConfirmDialog
          title={s(m, "cmReportTitle")}
          confirmLabel={s(m, "cmReport")}
          onCancel={() => setReporting(null)}
          onConfirm={(text) => {
            const target = reporting;
            setReporting(null);
            void run(async () => {
              await backend.report(target.id, text);
              setNotice(s(m, "cmReported"));
            });
          }}
        >
          {(text, setText) => (
            <textarea
              rows={3}
              maxLength={500}
              value={text}
              aria-label={s(m, "cmReportReason")}
              placeholder={s(m, "cmReportReason")}
              onChange={(event) => setText(event.target.value)}
            />
          )}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

export { ApiError, guard };

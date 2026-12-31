"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BoardGlyph, CfpCountdown } from "@/components/event-board";
import { PersonName } from "@/components/person-name";
import { InfoTip } from "@/components/info-tip";
import { useLocale } from "@/components/locale";
import { CFP_CHECKS, CFP_RESULTS, countChars, type CfpLimits } from "@/src/shared/event-catalog";
import { cfpResultLabel, eventMessages } from "@/src/shared/event-messages";
import { translateError } from "@/src/shared/messages";

export type CfpModel = {
  id: string;
  eventId: string;
  eventTitle: string;
  eventHref: string;
  cfpUrl: string;
  cfpDeadline: string;
  limits: CfpLimits;
  ownerId: string;
  ownerName: string;
  qualified: string[];
  title: string;
  abstract: string;
  audience: string;
  takeaways: string;
  outline: string;
  bio: string;
  talkLength: string;
  talkFormat: string;
  checklist: Record<string, boolean>;
  result: string;
  applicationId: string | null;
  applicationHref: string | null;
  shares: { userId: string; name: string }[];
  comments: { id: string; authorId: string; authorName: string; body: string; createdAt: string }[];
  canEdit: boolean;
};

export type CfpAdapter = {
  save: (input: { fields: Record<string, string>; checklist: Record<string, boolean>; result: string; saveBioAsDefault: boolean }) => Promise<string | null>;
  share?: (userId: string, remove: boolean) => Promise<string | null>;
  comment?: (body: string) => Promise<string | null>;
  toTalk: () => Promise<{ href?: string; error?: string }>;
};

type FieldKey = "title" | "abstract" | "audience" | "takeaways" | "outline" | "bio" | "talkLength" | "talkFormat";

export function CfpWorkspace({ model, adapter, candidates, today }: { model: CfpModel; adapter: CfpAdapter; candidates: { id: string; name: string }[]; today: string }) {
  const locale = useLocale();
  const m = eventMessages(locale);
  const router = useRouter();
  const [fields, setFields] = useState<Record<FieldKey, string>>({
    title: model.title,
    abstract: model.abstract,
    audience: model.audience,
    takeaways: model.takeaways,
    outline: model.outline,
    bio: model.bio,
    talkLength: model.talkLength,
    talkFormat: model.talkFormat,
  });
  const [checklist, setChecklist] = useState<Record<string, boolean>>(model.checklist);
  const [result, setResult] = useState(model.result);
  const [reuse, setReuse] = useState(false);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState("");
  const [shareId, setShareId] = useState("");
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState(false);
  const editable = model.canEdit;

  const labels: Record<FieldKey, string> = {
    title: m.titleField,
    abstract: m.abstractField,
    audience: m.audienceField,
    takeaways: m.takeawaysField,
    outline: m.outlineField,
    bio: m.bioField,
    talkLength: m.lengthField,
    talkFormat: m.talkFormatField,
  };
  const checks: Record<string, string> = {
    confidentiality: m.checkConfidentiality,
    employer: m.checkEmployer,
    license: m.checkLicense,
    bio: m.checkBio,
    reviewed: m.checkReviewed,
  };

  async function copy(key: FieldKey) {
    try {
      await navigator.clipboard.writeText(fields[key]);
      setCopied(key);
      setTimeout(() => setCopied(""), 1600);
    } catch {
      setMessage(m.copyFailed);
    }
  }

  async function save() {
    setPending(true);
    setMessage("");
    const error = await adapter.save({ fields, checklist, result, saveBioAsDefault: reuse });
    setPending(false);
    setMessage(error ? translateError(error, locale) : m.saved);
    if (!error) router.refresh();
  }

  async function toTalk() {
    setPending(true);
    if (editable) await adapter.save({ fields, checklist, result, saveBioAsDefault: reuse });
    const outcome = await adapter.toTalk();
    setPending(false);
    if (outcome.href) router.push(outcome.href);
    else setMessage(translateError(outcome.error ?? m.saveFailed, locale));
  }

  function field(key: FieldKey, kind: "input" | "textarea", limit?: number, placeholder?: string) {
    const n = countChars(fields[key]);
    const over = limit !== undefined && n > limit;
    return (
      <div className="field cfp-field" key={key}>
        <div className="cfp-field-head">
          <label htmlFor={`cfp-${key}`}>{labels[key]}</label>
          <button type="button" className="cfp-copy" onClick={() => void copy(key)} aria-label={`${m.copy}: ${labels[key]}`}>
            <BoardGlyph name={copied === key ? "check" : "copy"} />
            {copied === key ? m.copied : m.copy}
          </button>
        </div>
        {kind === "textarea" ? (
          <textarea id={`cfp-${key}`} rows={key === "abstract" || key === "outline" ? 6 : 3} value={fields[key]} readOnly={!editable} onChange={(e) => setFields({ ...fields, [key]: e.target.value })} />
        ) : (
          <input id={`cfp-${key}`} value={fields[key]} placeholder={placeholder} readOnly={!editable} onChange={(e) => setFields({ ...fields, [key]: e.target.value })} />
        )}
        {limit !== undefined ? (
          <span className={`cfp-count${over ? " over" : ""}`}>
            {m.chars(n, limit)}
            {over ? ` · ${m.overLimit}` : ""}
          </span>
        ) : null}
      </div>
    );
  }

  const done = CFP_CHECKS.filter((key) => checklist[key]).length;

  return (
    <>
      <p className="eyebrow">
        <Link href={model.eventHref}>{model.eventTitle}</Link>
      </p>
      <div className="heading-row">
        <h1>{m.cfpWorkspace}</h1>
        <InfoTip text={m.cfpHelpTip} />
      </div>
      <p className="ev-card-chips" style={{ marginTop: 10 }}>
        <CfpCountdown deadline={model.cfpDeadline} open={Boolean(model.cfpDeadline) && model.cfpDeadline >= today} today={today} />
        <span className="ev-chip">{cfpResultLabel(result, locale)}</span>
        {!editable ? <span className="ev-chip"><PersonName name={m.draftOf(model.ownerName)} qualified={model.qualified.includes(model.ownerId)} locale={locale} /></span> : null}
        {model.cfpUrl ? (
          <a className="ev-chip ev-cfp" href={model.cfpUrl} target="_blank" rel="noopener noreferrer">
            <BoardGlyph name="cfp" />
            {m.openCfpSite}
          </a>
        ) : null}
      </p>
      {!editable ? <p className="muted">{m.readOnly}</p> : null}

      <div className="cfp-layout">
        <section className="card stack cfp-fields">
          {field("title", "input", model.limits.title)}
          {field("abstract", "textarea", model.limits.abstract)}
          {field("audience", "textarea")}
          {field("takeaways", "textarea")}
          {field("outline", "textarea")}
          {field("bio", "textarea", model.limits.bio)}
          {editable ? (
            <label className="cfp-check">
              <input type="checkbox" checked={reuse} onChange={(e) => setReuse(e.target.checked)} />
              <span>{m.bioReuse}</span>
            </label>
          ) : null}
          <div className="grid-2">
            {field("talkLength", "input", undefined, m.lengthPlaceholder)}
            {field("talkFormat", "input", undefined, m.formatPlaceholder)}
          </div>
          {editable ? (
            <div className="cfp-savebar">
              <button className="btn primary" type="button" disabled={pending} onClick={() => void save()}>{m.save}</button>
              {model.applicationHref ? (
                <Link className="btn" href={model.applicationHref}><BoardGlyph name="mic" /> {m.openTalk}</Link>
              ) : (
                <button className="btn" type="button" disabled={pending} onClick={() => void toTalk()}>
                  <BoardGlyph name="mic" /> {m.toTalk}
                </button>
              )}
              {message ? <span className={message === m.saved ? "muted" : "error"} role="status">{message}</span> : null}
            </div>
          ) : message ? <p className="error">{message}</p> : null}
        </section>

        <aside className="cfp-side">
          <section className="card">
            <h2>{m.result}</h2>
            <div className="cfp-results" role="group" aria-label={m.result}>
              {CFP_RESULTS.map((value) => (
                <button key={value} type="button" aria-pressed={result === value} disabled={!editable} onClick={() => setResult(value)}>
                  {cfpResultLabel(value, locale)}
                </button>
              ))}
            </div>
          </section>

          <section className="card">
            <h2>
              {m.checklist} <span className="count">{done}/{CFP_CHECKS.length}</span>
            </h2>
            {CFP_CHECKS.map((key) => (
              <label className="cfp-check" key={key}>
                <input type="checkbox" checked={checklist[key] === true} disabled={!editable} onChange={(e) => setChecklist({ ...checklist, [key]: e.target.checked })} />
                <span>{checks[key]}</span>
              </label>
            ))}
          </section>

          {editable && adapter.share ? (
            <section className="card stack">
              <h2>{m.share}</h2>
              {model.shares.length > 0 ? (
                <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                  {model.shares.map((share) => (
                    <li key={share.userId} className="ev-action-row" style={{ justifyContent: "space-between" }}>
                      <span>{share.name}</span>
                      <button type="button" className="cfp-copy" onClick={() => void adapter.share!(share.userId, true).then(() => router.refresh())}>{m.removeShare}</button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="ev-action-row">
                <select aria-label={m.shareWith} value={shareId} onChange={(e) => setShareId(e.target.value)} style={{ flex: 1, minHeight: 44 }}>
                  <option value="">{m.shareWith}</option>
                  {candidates.filter((c) => !model.shares.some((s) => s.userId === c.id)).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <button type="button" className="btn" disabled={!shareId} onClick={() => void adapter.share!(shareId, false).then(() => { setShareId(""); router.refresh(); })}>{m.addShare}</button>
              </div>
            </section>
          ) : null}

          {adapter.comment ? (
            <section className="card stack">
              <h2>{m.feedback}</h2>
              {model.comments.map((item) => (
                <div className="cfp-comment" key={item.id}>
                  <PersonName strong name={item.authorName} qualified={model.qualified.includes(item.authorId)} locale={locale} />
                  <span style={{ whiteSpace: "pre-wrap" }}>{item.body}</span>
                </div>
              ))}
              <textarea aria-label={m.feedback} rows={3} placeholder={m.commentPlaceholder} value={comment} onChange={(e) => setComment(e.target.value)} />
              <div className="form-actions">
                <button type="button" className="btn" disabled={!comment.trim()} onClick={() => void adapter.comment!(comment).then((error) => { if (!error) setComment(""); router.refresh(); })}>{m.send}</button>
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}

export function ServerCfpWorkspace({ model, candidates, today }: { model: CfpModel; candidates: { id: string; name: string }[]; today: string }) {
  async function post(body: unknown): Promise<{ ok: boolean; error?: string; id?: string }> {
    const response = await fetch(`/api/cfp/${model.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const payload = (await response.json().catch(() => ({}))) as { error?: string; id?: string };
    return { ok: response.ok, error: payload.error, id: payload.id };
  }
  const adapter: CfpAdapter = {
    save: async (input) => {
      const result = await post({ action: "save", ...input });
      return result.ok ? null : result.error ?? "save failed";
    },
    share: async (userId, remove) => {
      const result = await post({ action: remove ? "unshare" : "share", userId });
      return result.ok ? null : result.error ?? "share failed";
    },
    comment: async (body) => {
      const result = await post({ action: "comment", body });
      return result.ok ? null : result.error ?? "comment failed";
    },
    toTalk: async () => {
      const result = await post({ action: "to_talk" });
      return result.ok && result.id ? { href: `/applications/${result.id}` } : { error: result.error };
    },
  };
  return <CfpWorkspace model={model} adapter={adapter} candidates={candidates} today={today} />;
}

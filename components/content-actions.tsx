"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { useLocale, useMessages } from "@/components/locale";
import { translateError } from "@/src/shared/messages";
import { changedSinceRequest, type ContentArticle, type MailingView } from "@/src/shared/content-model";

async function post(url: string, body: unknown): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const payload = (await response.json().catch(() => ({}))) as { error?: string };
  return { ok: response.ok, error: payload.error };
}

export function ContentActions({
  article,
  mailing,
  mailConfigured,
}: {
  article: Pick<ContentArticle, "id" | "kind" | "status" | "reviewState" | "requestedVersion" | "version" | "canManageDraft" | "canPublish" | "canMail">;
  mailing: MailingView | null;
  mailConfigured: boolean;
}) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState("");
  const { canPublish, canMail, canManageDraft } = article;
  const draft = article.status === "draft";

  async function run(action: string, extra: Record<string, unknown> = {}) {
    setPending(true);
    setMessage("");
    const result = await post(`/api/articles/${article.id}`, { action, ...extra });
    setPending(false);
    if (!result.ok) {
      setMessage(translateError(result.error ?? m.actionFailed, locale));
      return;
    }
    if (action === "delete") router.push(`/${article.kind}`);
    router.refresh();
  }

  const changed = changedSinceRequest(article);
  const canRequest = canManageDraft && (article.reviewState !== "requested" || changed);
  const publish = (sendEmail: boolean) => {
    if (changed && !window.confirm(m.contentChangedConfirm)) return;
    void run("publish", { version: article.version, confirmChanged: changed, sendEmail });
  };
  if (!canPublish && !canMail && !canManageDraft) return null;

  return (
    <>
      {canPublish && draft ? (
        canMail ? (
          <span className="content-publish-group" role="group" aria-label={m.contentPublish}>
            <button className="btn primary" type="button" disabled={pending || !mailConfigured} onClick={() => publish(true)} title={mailConfigured ? undefined : m.contentMailNotConfigured}>
              <Icon name="publish" />
              {m.contentPublishAndMail}
            </button>
            <button className="btn" type="button" disabled={pending} onClick={() => publish(false)}>
              {mailConfigured ? m.contentPublishNoMail : m.contentPublish}
            </button>
          </span>
        ) : (
          <button className="btn primary" type="button" disabled={pending} onClick={() => publish(false)}>
            <Icon name="publish" />
            {m.contentPublish}
          </button>
        )
      ) : null}
      {canRequest ? (
        <button className="btn primary" type="button" disabled={pending} onClick={() => void run("request", { version: article.version })}>
          {m.contentRequestPublish}
        </button>
      ) : null}
      {canPublish && draft && article.reviewState === "requested" ? (
        <span className="content-return">
          <input aria-label={m.contentReturnNote} placeholder={m.contentReturnNote} value={note} onChange={(event) => setNote(event.target.value)} />
          <button className="btn" type="button" disabled={pending} onClick={() => void run("return", { note })}>
            <Icon name="sendBack" />
            {m.contentReturn}
          </button>
        </span>
      ) : null}
      {canPublish && !draft ? (
        <button className="btn" type="button" disabled={pending} onClick={() => void run("unpublish")}>
          {m.contentUnpublish}
        </button>
      ) : null}
      {canMail && !draft && (!mailing || mailing.status === "skipped" || mailing.resendable) ? (
        <button className="btn" type="button" disabled={pending || !mailConfigured} onClick={() => void run("email")} title={mailConfigured ? undefined : m.contentMailNotConfigured}>
          {!mailing?.resendable ? m.contentMailSendLater : mailing.failed > 0 ? m.contentMailResend : m.contentMailResume}
        </button>
      ) : null}
      {canManageDraft ? (
        <button
          className="btn danger"
          type="button"
          disabled={pending}
          onClick={() => {
            if (window.confirm(m.contentDeleteConfirm)) void run("delete");
          }}
        >
          {m.contentDelete}
        </button>
      ) : null}
      {canMail && !mailConfigured ? <p className="muted content-mail-note">{m.contentMailNotConfigured}</p> : null}
      {message ? <p className="error">{message}</p> : null}
    </>
  );
}

export function MailingPanel({ mailing, mailConfigured }: { mailing: MailingView | null; mailConfigured: boolean }) {
  const m = useMessages();
  if (!mailing) return null;
  const statusLabel =
    mailing.status === "done" ? (mailing.failed > 0 ? m.contentMailPartlyFailed : m.contentMailDone) : mailing.status === "skipped" ? m.contentMailSkipped : m.contentMailSending;
  return (
    <section className="card content-mailing" aria-label={m.contentMailTitle}>
      <h2>
        <Icon name="publish" /> {m.contentMailTitle}
      </h2>
      <p className="content-badges">
        <span className={`content-badge ${mailing.status === "done" && mailing.failed === 0 ? "published" : mailing.status === "skipped" ? "draft" : "requested"}`}>{statusLabel}</span>
      </p>
      {mailing.status === "skipped" ? (
        <p className="muted">{mailing.skipReason === "not_configured" || !mailConfigured ? m.contentMailReasonNotConfigured : m.contentMailReasonNotPublished}</p>
      ) : null}
      {mailing.resendable ? <p>{mailing.failed > 0 ? m.contentMailResendNote : m.contentMailResumeNote}</p> : null}
      {mailing.possiblySent > 0 ? <p className="muted">{m.contentMailUncertain(mailing.possiblySent)}</p> : null}
      <dl className="content-mail-counts">
        <div>
          <dt>{m.contentMailSent}</dt>
          <dd>{mailing.sent}</dd>
        </div>
        <div>
          <dt>{m.contentMailFailed}</dt>
          <dd>{mailing.failed}</dd>
        </div>
        <div>
          <dt>{m.contentMailSkippedCount}</dt>
          <dd>{mailing.skipped}</dd>
        </div>
        <div>
          <dt>{m.contentMailSending}</dt>
          <dd>{mailing.pending}</dd>
        </div>
      </dl>
    </section>
  );
}

export function BlogSubscriptionToggle({ initial, mailConfigured }: { initial: boolean; mailConfigured: boolean }) {
  const m = useMessages();
  const [on, setOn] = useState(initial);
  const [pending, setPending] = useState(false);
  async function toggle() {
    setPending(true);
    const response = await fetch("/api/blog/subscription", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ optedIn: !on }),
    });
    if (response.ok) setOn(!on);
    setPending(false);
  }
  return (
    <section className="card content-subscription">
      <div className="content-sub-row">
        <span className="heading-row">
          <Icon name="publish" />
          <strong>{m.contentMailOptIn}</strong>
        </span>
        <button type="button" role="switch" aria-checked={on} aria-label={m.contentMailOptIn} className="switch" disabled={pending} onClick={() => void toggle()}>
          <span className="switch-knob" />
        </button>
      </div>
      <p className="muted">{m.contentMailOptInTip}</p>
      {!mailConfigured ? <p className="muted">{m.contentMailNotConfigured}</p> : null}
    </section>
  );
}

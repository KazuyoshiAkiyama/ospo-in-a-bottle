"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { useLocale, useMessages } from "@/components/locale";
import { translateError, type Messages } from "@/src/shared/messages";
import type { DecisionAction } from "@/src/shared/workflow-actions";

type Action = { action: DecisionAction; comment: "required" | "optional" };

const DECISION_ICONS: Record<DecisionAction, IconName> = {
  approve: "approve",
  to_legal: "shield",
  send_back: "sendBack",
  reject: "reject",
  report: "check",
};

export function decisionLabels(m: Messages): Record<DecisionAction, string> {
  return { approve: m.approve, to_legal: m.sendToLegal, send_back: m.sendBack, reject: m.reject, report: m.reportAndComplete };
}

export function DecisionBar({ id, lockVersion, actions }: { id: string; lockVersion: number; actions: Action[] }) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [comment, setComment] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const needsComment = actions.some((item) => item.comment === "required");

  async function run(action: Action["action"]) {
    const chosen = actions.find((item) => item.action === action);
    if (chosen?.comment === "required" && comment.trim().length === 0) {
      setMessage(m.commentNeeded);
      return;
    }
    setPending(true);
    setMessage("");
    const response = await fetch(`/api/applications/${id}/transition`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, comment, lockVersion }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string; warning?: string };
    setPending(false);
    if (!response.ok) {
      setMessage(translateError(body.error ?? m.errorTitle, locale));
      return;
    }
    setComment("");
    if (body.warning) setMessage(translateError(body.warning, locale));
    if (!body.warning) {
      const next = await fetch(`/api/inbox?except=${encodeURIComponent(id)}`);
      const queue = (await next.json().catch(() => ({}))) as { nextId?: string | null };
      if (next.ok && queue.nextId) {
        router.push(`/applications/${queue.nextId}`);
        return;
      }
      if (next.ok) {
        router.push("/");
        return;
      }
    }
    router.refresh();
  }

  const labels = decisionLabels(m);
  const reporting = actions.every((item) => item.action === "report");

  return (
    <section className="card decision-box">
      <div className="heading-row">
        <h2>{reporting ? m.actionReport : m.decision}</h2>
        {reporting ? null : <InfoTip text={m.sendBackHint} />}
      </div>
      <div className="field">
        <label htmlFor="comment">{reporting ? m.reportContents : needsComment ? m.commentRequired : m.comment}</label>
        <textarea id="comment" value={comment} maxLength={1000} onChange={(event) => setComment(event.target.value)} />
      </div>
      {message ? <p className={message.includes("デモ") || message.toLowerCase().includes("demo") ? "banner" : "error"}>{message}</p> : null}
      <div className="decision">
        {actions.map((item) => (
          <button
            key={item.action}
            className={item.action === "approve" || item.action === "report" ? "btn primary" : item.action === "reject" ? "btn danger" : "btn"}
            type="button"
            disabled={pending}
            onClick={() => void run(item.action)}
          >
            <Icon name={DECISION_ICONS[item.action]} />
            {labels[item.action]}
          </button>
        ))}
      </div>
    </section>
  );
}

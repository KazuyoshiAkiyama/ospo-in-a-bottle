"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLocale, useMessages } from "@/components/locale";
import { ManagerField, initialManager, type ManagerChoice } from "@/components/manager-field";
import { tierLabel, translateError } from "@/src/shared/messages";

async function post(url: string, body: unknown): Promise<{ ok: boolean; error?: string; id?: string }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as { error?: string; id?: string };
  return { ok: response.ok, error: payload.error, id: payload.id };
}

export function ProjectForm() {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [name, setName] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const result = await post("/api/projects", { name, repoUrl });
    setPending(false);
    if (!result.ok || !result.id) {
      setMessage(translateError(result.error ?? m.registerFailed, locale));
      return;
    }
    router.push(`/projects/${result.id}`);
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>{m.registerProject}</h2>
      <div className="field">
        <label htmlFor="projectName">{m.name}</label>
        <input id="projectName" value={name} onChange={(event) => setName(event.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="repoUrl">{m.repoUrl}</label>
        <input id="repoUrl" value={repoUrl} onChange={(event) => setRepoUrl(event.target.value)} placeholder="https://" required />
      </div>
      {message ? <p className="error">{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        {m.registerCandidate}
      </button>
    </form>
  );
}

export function TierForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [tier, setTier] = useState("preapproved");
  const [conditions, setConditions] = useState("");
  const [prohibitionReason, setProhibitionReason] = useState("");
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(false);
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    setOk(false);
    const result = await post(`/api/projects/${projectId}`, { action: "decide", tier, conditions, prohibitionReason });
    setPending(false);
    setOk(result.ok);
    setMessage(result.ok ? m.decided : translateError(result.error ?? m.decideFailed, locale));
    if (result.ok) router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>{m.decideTier}</h2>
      <div className="field">
        <label htmlFor="tier">{m.tier}</label>
        <select id="tier" value={tier} onChange={(event) => setTier(event.target.value)}>
          <option value="preapproved">{m.tierPreapproved}</option>
          <option value="conditional">{m.tierConditional}</option>
          <option value="individual">{m.tierIndividual}</option>
          <option value="prohibited">{m.tierProhibited}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="conditions">{m.conditions}</label>
        <textarea id="conditions" value={conditions} onChange={(event) => setConditions(event.target.value)} />
      </div>
      {tier === "prohibited" ? (
        <div className="field">
          <label htmlFor="prohibitionReason">{m.prohibition}</label>
          <textarea id="prohibitionReason" value={prohibitionReason} onChange={(event) => setProhibitionReason(event.target.value)} required />
        </div>
      ) : null}
      {message ? <p className={ok ? "muted" : "error"}>{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        {m.decideAction}
      </button>
    </form>
  );
}

export function ProjectStaffForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(false);

  async function run(action: "rereview" | "exclude") {
    setMessage("");
    setOk(false);
    const result = await post(`/api/projects/${projectId}`, { action, reason });
    setOk(result.ok);
    setMessage(result.ok ? m.updatedOk : translateError(result.error ?? m.updateFailed, locale));
    if (result.ok) router.refresh();
  }

  return (
    <div className="card stack">
      <h2>{m.review}</h2>
      <div className="field">
        <label htmlFor="rereviewReason">{m.rereviewReason}</label>
        <textarea id="rereviewReason" value={reason} onChange={(event) => setReason(event.target.value)} />
      </div>
      {message ? <p className={ok ? "muted" : "error"}>{message}</p> : null}
      <div className="row">
        <button className="btn" type="button" onClick={() => run("rereview")}>
          {m.markRereview}
        </button>
        <button className="btn" type="button" onClick={() => run("exclude")}>
          {m.excludeProject}
        </button>
      </div>
    </div>
  );
}

export function QualificationApplyForm() {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [note, setNote] = useState("");
  const [accountUsageConfirmed, setAccountUsageConfirmed] = useState(false);
  const [conflictOfInterest, setConflictOfInterest] = useState(false);
  const [claSigningAuthority, setClaSigningAuthority] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const result = await post("/api/qualifications", { note, accountUsageConfirmed, conflictOfInterest, claSigningAuthority });
    setPending(false);
    if (!result.ok || !result.id) {
      setMessage(translateError(result.error ?? m.applyFailed, locale));
      return;
    }
    router.push(`/qualifications/${result.id}`);
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>{m.applyQualification}</h2>
      <p className="muted">{m.qualificationHelp}</p>
      <label className="check">
        <input type="checkbox" checked={accountUsageConfirmed} onChange={(event) => setAccountUsageConfirmed(event.target.checked)} />
        {m.accountWork}
      </label>
      <label className="check">
        <input type="checkbox" checked={conflictOfInterest} onChange={(event) => setConflictOfInterest(event.target.checked)} />
        {m.hasConflict}
      </label>
      <label className="check">
        <input type="checkbox" checked={claSigningAuthority} onChange={(event) => setClaSigningAuthority(event.target.checked)} />
        {m.canSignCla}
      </label>
      <div className="field">
        <label htmlFor="qualificationNote">{m.note}</label>
        <textarea id="qualificationNote" value={note} onChange={(event) => setNote(event.target.value)} />
      </div>
      {message ? <p className="error">{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        {m.apply}
      </button>
    </form>
  );
}

export function QualificationActions({
  qualificationId,
  lockVersion,
  choices,
  canRenew,
  status,
  managers,
  managerId,
}: {
  qualificationId: string;
  lockVersion: number;
  choices: { action: string; label: string; comment: boolean }[];
  canRenew: boolean;
  status: string;
  managers?: ManagerChoice[];
  managerId: string | null;
}) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [comment, setComment] = useState("");
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(false);
  const [pending, setPending] = useState(false);
  const [manager, setManager] = useState(() => initialManager(managers ?? [], managerId));
  const needsComment = choices.some((choice) => choice.comment);

  function labelFor(action: string): string {
    if (action === "submit") return m.submitQualification;
    if (action === "send_back") return m.sendBackQualification;
    if (action === "reject") return m.rejectQualification;
    if (action === "approve") return status === "manager_consent" ? m.consent : m.grant;
    return action;
  }

  async function run(action: string) {
    setPending(true);
    setMessage("");
    setOk(false);
    const result = await post(`/api/qualifications/${qualificationId}`, {
      action,
      comment,
      lockVersion,
      managerId: managers ? manager : undefined,
    });
    setPending(false);
    setOk(result.ok);
    setMessage(result.ok ? m.updatedOk : translateError(result.error ?? m.updateFailed, locale));
    if (result.ok) router.refresh();
  }

  if (choices.length === 0 && !canRenew) return null;
  return (
    <div className="card stack">
      <h2>{m.decision}</h2>
      {needsComment ? (
        <div className="field">
          <label htmlFor="qualificationComment">{m.comment}</label>
          <textarea id="qualificationComment" value={comment} onChange={(event) => setComment(event.target.value)} />
        </div>
      ) : null}
      {canRenew && managers ? <ManagerField managers={managers} value={manager} disabled={pending} onChange={setManager} /> : null}
      {message ? <p className={ok ? "muted" : "error"}>{message}</p> : null}
      <div className="row">
        {choices.map((choice) => (
          <button key={choice.action} className="btn primary" type="button" disabled={pending} onClick={() => run(choice.action)}>
            {labelFor(choice.action)}
          </button>
        ))}
        {canRenew ? (
          <button className="btn primary" type="button" disabled={pending} onClick={() => run("renew")}>
            {m.renewQualification}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function NoteForm({ projects }: { projects: { id: string; name: string; tier: string }[] }) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [content, setContent] = useState("");
  const [changeUrl, setChangeUrl] = useState("");
  const [changeCategory, setChangeCategory] = useState("bugfix");
  const [outOfScope, setOutOfScope] = useState(false);
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(false);
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    setOk(false);
    const result = await post("/api/contribution-notes", { projectId, content, outOfScope, changeUrl, changeCategory });
    setPending(false);
    if (!result.ok) {
      setMessage(translateError(result.error ?? m.submitFailed, locale));
      return;
    }
    setContent("");
    setOk(true);
    setMessage(m.submitted);
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>{m.fileNote}</h2>
      <div className="field">
        <label htmlFor="noteUrl">{m.pullRequestUrl}</label>
        <input id="noteUrl" value={changeUrl} placeholder="https://github.com/example/queue-js/pull/12" onChange={(event) => setChangeUrl(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="noteCategory">{m.changeCategory}</label>
        <select id="noteCategory" value={changeCategory} onChange={(event) => setChangeCategory(event.target.value)}>
          <option value="bugfix">{m.changeBugfix}</option>
          <option value="docs">{m.changeDocs}</option>
          <option value="chore">{m.changeChore}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="noteProject">{m.eligibleProject}</label>
        <select id="noteProject" value={projectId} onChange={(event) => setProjectId(event.target.value)} required>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name} ({tierLabel(project.tier, locale)})
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="noteContent">{m.body}</label>
        <textarea id="noteContent" value={content} placeholder={m.noteSummary} onChange={(event) => setContent(event.target.value)} required />
      </div>
      <label className="check">
        <input type="checkbox" checked={outOfScope} onChange={(event) => setOutOfScope(event.target.checked)} />
        {m.outOfScope}
      </label>
      {message ? <p className={ok ? "muted" : "error"}>{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending || projects.length === 0}>
        {m.fileAction}
      </button>
    </form>
  );
}

export function NoteStaffButtons({
  noteId,
  lockVersion,
  status,
  canConvert,
}: {
  noteId: string;
  lockVersion: number;
  status: string;
  canConvert: boolean;
}) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(false);
  if (status !== "notified" && status !== "recorded") return null;

  async function run(action: "record" | "convert") {
    const result = await post(`/api/contribution-notes/${noteId}`, { action, lockVersion });
    setOk(result.ok);
    setMessage(result.ok ? m.updatedOk : translateError(result.error ?? m.updateFailed, locale));
    if (result.ok) router.refresh();
  }

  return (
    <div className="row">
      {status === "notified" ? (
        <button className="btn" type="button" onClick={() => run("record")}>
          {m.markRecorded}
        </button>
      ) : null}
      {canConvert ? (
        <button className="btn" type="button" onClick={() => run("convert")}>
          {m.convertNote}
        </button>
      ) : null}
      {message ? <p className={ok ? "muted" : "error"}>{message}</p> : null}
    </div>
  );
}

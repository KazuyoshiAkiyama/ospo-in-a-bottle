"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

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
      setMessage(result.error ?? "登録できませんでした");
      return;
    }
    router.push(`/projects/${result.id}`);
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>プロジェクトを登録</h2>
      <div className="field">
        <label htmlFor="projectName">名前</label>
        <input id="projectName" value={name} onChange={(event) => setName(event.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="repoUrl">リポジトリURL</label>
        <input id="repoUrl" value={repoUrl} onChange={(event) => setRepoUrl(event.target.value)} placeholder="https://" required />
      </div>
      {message ? <p className="error">{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        候補として登録
      </button>
    </form>
  );
}

export function TierForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [tier, setTier] = useState("preapproved");
  const [conditions, setConditions] = useState("");
  const [prohibitionReason, setProhibitionReason] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const result = await post(`/api/projects/${projectId}`, { action: "decide", tier, conditions, prohibitionReason });
    setPending(false);
    setMessage(result.ok ? "確定しました" : (result.error ?? "確定できませんでした"));
    if (result.ok) router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>ティアを確定</h2>
      <div className="field">
        <label htmlFor="tier">ティア</label>
        <select id="tier" value={tier} onChange={(event) => setTier(event.target.value)}>
          <option value="preapproved">事前承認</option>
          <option value="conditional">条件付き</option>
          <option value="individual">個別の申請が必要</option>
          <option value="prohibited">貢献禁止</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="conditions">条件</label>
        <textarea id="conditions" value={conditions} onChange={(event) => setConditions(event.target.value)} />
      </div>
      {tier === "prohibited" ? (
        <div className="field">
          <label htmlFor="prohibitionReason">禁止の理由</label>
          <textarea id="prohibitionReason" value={prohibitionReason} onChange={(event) => setProhibitionReason(event.target.value)} required />
        </div>
      ) : null}
      {message ? <p className={message === "確定しました" ? "muted" : "error"}>{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        確定する
      </button>
    </form>
  );
}

export function ProjectStaffForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");

  async function run(action: "rereview" | "exclude") {
    setMessage("");
    const result = await post(`/api/projects/${projectId}`, { action, reason });
    setMessage(result.ok ? "更新しました" : (result.error ?? "更新できませんでした"));
    if (result.ok) router.refresh();
  }

  return (
    <div className="card stack">
      <h2>見直し</h2>
      <div className="field">
        <label htmlFor="rereviewReason">再審査の理由</label>
        <textarea id="rereviewReason" value={reason} onChange={(event) => setReason(event.target.value)} />
      </div>
      {message ? <p className={message === "更新しました" ? "muted" : "error"}>{message}</p> : null}
      <div className="row">
        <button className="btn" type="button" onClick={() => run("rereview")}>
          再審査にする
        </button>
        <button className="btn" type="button" onClick={() => run("exclude")}>
          一覧から外す
        </button>
      </div>
    </div>
  );
}

export function QualificationApplyForm() {
  const router = useRouter();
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
      setMessage(result.error ?? "申請できませんでした");
      return;
    }
    router.push(`/qualifications/${result.id}`);
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>資格を申請</h2>
      <p className="muted">必須研修の受講記録が必要です。上長の同意のあと、OSPO が付与します。</p>
      <label className="check">
        <input type="checkbox" checked={accountUsageConfirmed} onChange={(event) => setAccountUsageConfirmed(event.target.checked)} />
        アカウントは業務で使います
      </label>
      <label className="check">
        <input type="checkbox" checked={conflictOfInterest} onChange={(event) => setConflictOfInterest(event.target.checked)} />
        利益相反があります
      </label>
      <label className="check">
        <input type="checkbox" checked={claSigningAuthority} onChange={(event) => setClaSigningAuthority(event.target.checked)} />
        CLA に署名する権限があります
      </label>
      <div className="field">
        <label htmlFor="qualificationNote">補足</label>
        <textarea id="qualificationNote" value={note} onChange={(event) => setNote(event.target.value)} />
      </div>
      {message ? <p className="error">{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        申請する
      </button>
    </form>
  );
}

export function QualificationActions({
  qualificationId,
  lockVersion,
  choices,
  canRenew,
}: {
  qualificationId: string;
  lockVersion: number;
  choices: { action: string; label: string; comment: boolean }[];
  canRenew: boolean;
}) {
  const router = useRouter();
  const [comment, setComment] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const needsComment = choices.some((choice) => choice.comment);

  async function run(action: string) {
    setPending(true);
    setMessage("");
    const result = await post(`/api/qualifications/${qualificationId}`, { action, comment, lockVersion });
    setPending(false);
    setMessage(result.ok ? "更新しました" : (result.error ?? "更新できませんでした"));
    if (result.ok) router.refresh();
  }

  if (choices.length === 0 && !canRenew) return null;
  return (
    <div className="card stack">
      <h2>判断</h2>
      {needsComment ? (
        <div className="field">
          <label htmlFor="qualificationComment">コメント</label>
          <textarea id="qualificationComment" value={comment} onChange={(event) => setComment(event.target.value)} />
        </div>
      ) : null}
      {message ? <p className={message === "更新しました" ? "muted" : "error"}>{message}</p> : null}
      <div className="row">
        {choices.map((choice) => (
          <button key={choice.action} className="btn primary" type="button" disabled={pending} onClick={() => run(choice.action)}>
            {choice.label}
          </button>
        ))}
        {canRenew ? (
          <button className="btn primary" type="button" disabled={pending} onClick={() => run("renew")}>
            更新を申請する
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function NoteForm({ projects }: { projects: { id: string; name: string; tierLabel: string }[] }) {
  const router = useRouter();
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [content, setContent] = useState("");
  const [outOfScope, setOutOfScope] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const result = await post("/api/contribution-notes", { projectId, content, outOfScope });
    setPending(false);
    if (!result.ok) {
      setMessage(result.error ?? "提出できませんでした");
      return;
    }
    setContent("");
    setMessage("提出しました");
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>貢献を届け出る</h2>
      <div className="field">
        <label htmlFor="noteProject">プロジェクト</label>
        <select id="noteProject" value={projectId} onChange={(event) => setProjectId(event.target.value)} required>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}（{project.tierLabel}）
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="noteContent">内容</label>
        <textarea id="noteContent" value={content} onChange={(event) => setContent(event.target.value)} required />
      </div>
      <label className="check">
        <input type="checkbox" checked={outOfScope} onChange={(event) => setOutOfScope(event.target.checked)} />
        新しい公開、ライセンス変更、大規模、または機密に近い変更です
      </label>
      {message ? <p className={message === "提出しました" ? "muted" : "error"}>{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending || projects.length === 0}>
        届け出る
      </button>
    </form>
  );
}

export function NoteStaffButtons({ noteId, lockVersion, status }: { noteId: string; lockVersion: number; status: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  if (status !== "notified" && status !== "recorded") return null;

  async function run(action: "record" | "convert") {
    const result = await post(`/api/contribution-notes/${noteId}`, { action, lockVersion });
    setMessage(result.ok ? "更新しました" : (result.error ?? "更新できませんでした"));
    if (result.ok) router.refresh();
  }

  return (
    <div className="row">
      {status === "notified" ? (
        <button className="btn" type="button" onClick={() => run("record")}>
          記録済みにする
        </button>
      ) : null}
      <button className="btn" type="button" onClick={() => run("convert")}>
        通常申請へ切り替える
      </button>
      {message ? <p className={message === "更新しました" ? "muted" : "error"}>{message}</p> : null}
    </div>
  );
}

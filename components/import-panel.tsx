"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDateTime } from "@/src/shared/format";

type Duplicate = { filename: string; importedAt: string; rowCount: number };
type CsvError = { row: number | null; message: string };

export function ImportPanel() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<CsvError[]>([]);
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function send(confirm: boolean, mode: "add" | "replace") {
    if (!file) {
      setMessage("ファイルを選んでください");
      return;
    }
    if (confirm && reason.trim().length === 0) {
      setMessage("理由を記入してください");
      return;
    }
    setPending(true);
    setMessage("");
    setErrors([]);
    const body = new FormData();
    body.set("file", file);
    if (confirm) {
      body.set("confirm", "yes");
      body.set("mode", mode);
      body.set("reason", reason.trim());
    }
    const response = await fetch("/api/amounts/import", { method: "POST", body });
    const payload = (await response.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      duplicate?: Duplicate;
      errors?: CsvError[];
      rowCount?: number;
    };
    setPending(false);
    if (response.status === 409 && payload.duplicate) {
      setDuplicate(payload.duplicate);
      return;
    }
    if (!response.ok) {
      setDuplicate(null);
      setErrors(payload.errors ?? []);
      setMessage(payload.error ?? "取り込めませんでした");
      return;
    }
    setDuplicate(null);
    setReason("");
    setMessage(`${payload.rowCount ?? 0}件を取り込みました`);
    router.refresh();
  }

  return (
    <section className="card stack">
      <h2>CSVを取り込む</h2>
      <p className="muted">1行でもエラーがあると、ファイル全体を取り込みません。</p>
      <div className="field">
        <span id="file-label">ファイル</span>
        <label className="btn file-btn">
          {file ? file.name : "CSVを選ぶ"}
          <input
            id="file"
            type="file"
            accept=".csv,text/csv"
            aria-labelledby="file-label"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setDuplicate(null);
              setErrors([]);
              setMessage("");
            }}
          />
        </label>
      </div>
      <div className="form-actions">
        <button className="btn primary" type="button" disabled={pending} onClick={() => void send(false, "add")}>
          取り込む
        </button>
        <a className="btn" href="/api/amounts/sample">
          サンプル
        </a>
        <a className="btn" href="/api/amounts/sample?kind=errors">
          エラー例
        </a>
      </div>
      {duplicate ? (
        <div className="banner">
          <p>
            同じ内容のファイルが {formatDateTime(duplicate.importedAt)} に取り込まれています（{duplicate.filename}、{duplicate.rowCount}件）。
          </p>
          <div className="field">
            <label htmlFor="reason">もう一度取り込む理由</label>
            <textarea id="reason" value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} />
          </div>
          <div className="form-actions">
            <button className="btn" type="button" disabled={pending} onClick={() => void send(true, "replace")}>
              前回分を置き換える
            </button>
            <button className="btn" type="button" disabled={pending} onClick={() => void send(true, "add")}>
              追加する
            </button>
          </div>
        </div>
      ) : null}
      {message ? <p className={errors.length || message.includes("できません") || message.includes("選んで") || message.includes("記入") ? "error" : "muted"}>{message}</p> : null}
      {errors.length > 0 ? (
        <ul>
          {errors.map((error, index) => (
            <li key={`${error.row}-${index}`}>{error.row ? `${error.row}行目: ${error.message}` : error.message}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

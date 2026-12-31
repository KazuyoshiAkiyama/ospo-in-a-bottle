"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { useLocale } from "@/components/locale";
import { MarkdownEditor, type MarkdownEditorHandle } from "@/components/markdown-editor";
import { translateError } from "@/src/shared/messages";
import { COURSE_KINDS, COURSE_STATUSES, FILE_TYPES, type CourseInput, type CourseKind, type CourseStatus, type CourseView, type TrainingFile } from "@/src/shared/training";
import { trainingMessages } from "@/src/shared/training-messages";

type Reply = { id?: string; error?: string; code?: string };

export type CourseTransport = {
  save: (input: CourseInput, target: { id: string; version: number } | null, confirmed: boolean) => Promise<Reply>;
  upload: (file: File, onProgress: (percent: number) => void) => Promise<{ file?: TrainingFile; error?: string }>;
};

const apiTransport: CourseTransport = {
  async save(input, target, confirmed) {
    const response = await fetch(target ? `/api/training/courses/${target.id}` : "/api/training/courses", {
      method: target ? "PUT" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...input, version: target?.version, confirmed }),
    }).catch(() => null);
    return ((await response?.json().catch(() => null)) as Reply | null) ?? { error: "" };
  },
  async upload(file, onProgress) {
    const send = async (url: string, init: RequestInit) => {
      const response = await fetch(url, init);
      return (await response.json()) as { id: string; chunk: number; file?: TrainingFile | null; error?: string };
    };
    try {
      const started = await send("/api/training/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: file.name, size: file.size }) });
      if (started.error) return { error: started.error };
      for (let offset = 0; ; offset += started.chunk) {
        const sent = await send(`/api/training/upload?id=${started.id}&offset=${offset}`, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: file.slice(offset, offset + started.chunk) });
        if (sent.error) return { error: sent.error };
        if (sent.file) return { file: sent.file };
        onProgress(Math.floor(((offset + started.chunk) / file.size) * 100));
      }
    } catch {
      return { error: "" };
    }
  },
};

function playable(file: File): Promise<boolean> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    const finish = (ok: boolean) => {
      URL.revokeObjectURL(url);
      resolve(ok);
    };
    video.onloadeddata = () => finish(video.videoWidth > 0);
    video.onerror = () => finish(false);
    video.preload = "auto";
    video.src = url;
  });
}

export function CourseForm({
  course,
  maxMegabytes,
  transport = apiTransport,
  hrefFor = (id) => `/training/${id}`,
}: {
  course?: CourseView;
  maxMegabytes: number;
  transport?: CourseTransport;
  hrefFor?: (id: string) => string;
}) {
  const router = useRouter();
  const locale = useLocale();
  const m = trainingMessages(locale);
  const editor = useRef<MarkdownEditorHandle>(null);
  const [kind, setKind] = useState<CourseKind>(course?.kind ?? "link");
  const [files, setFiles] = useState<TrainingFile[]>(course?.files ?? []);
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);

  async function add(file: File) {
    setMessage("");
    setProgress(0);
    const plays = file.type.startsWith("video/") ? playable(file) : true;
    const result = await transport.upload(file, setProgress);
    setProgress(null);
    if (result.file) setFiles((current) => [...current, result.file!]);
    else return setMessage(result.error ? translateError(result.error, locale) : m.failed);
    if (!(await plays)) setMessage(m.notPlayable);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "");
    setPending(true);
    setMessage("");
    const reply = await transport.save(
      {
        code: course?.code ?? text("code"),
        kind,
        required: data.get("required") === "on",
        validityMonths: Number(text("validityMonths")),
        status: text("status") as CourseStatus,
        title: text("title"),
        summary: text("summary"),
        url: text("url"),
        body: editor.current?.getMarkdown() ?? course?.body ?? "",
        files: files.map((file) => file.id),
      },
      course ? { id: course.id, version: course.version } : null,
      confirming,
    );
    setPending(false);
    if (reply.id) {
      router.push(hrefFor(reply.id));
      router.refresh();
      return;
    }
    setConfirming(reply.code === "confirm");
    setMessage(reply.error ? translateError(reply.error, locale) : m.failed);
  }

  return (
    <form className="stack content-editor" onSubmit={(event) => void submit(event)} onChange={() => setConfirming(false)}>
      <div className="field">
        <label htmlFor="course-title">{m.name}</label>
        <input id="course-title" name="title" defaultValue={course?.title} maxLength={200} required />
      </div>
      {course ? null : (
        <div className="field">
          <label htmlFor="course-code">{m.code}</label>
          <input id="course-code" name="code" pattern="[A-Za-z0-9][A-Za-z0-9._\-]{0,63}" aria-describedby="course-code-help" required />
          <p id="course-code-help" className="muted">{m.codeHelp}</p>
        </div>
      )}
      <fieldset className="checks">
        <legend>{m.kindLabel}</legend>
        {COURSE_KINDS.map((value) => (
          <label key={value} className="check">
            <input type="radio" name="kind" checked={kind === value} onChange={() => setKind(value)} />
            {m.kind[value]}
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor="course-summary">{m.summary}</label>
        <textarea id="course-summary" name="summary" rows={2} maxLength={1000} defaultValue={course?.summary} />
      </div>
      <div className="field">
        <label htmlFor="course-url">{m.url}</label>
        <input id="course-url" name="url" type="url" defaultValue={course?.url} required={kind === "link"} aria-describedby="course-url-help" />
        <p id="course-url-help" className="muted">{m.urlHelp}</p>
      </div>
      <div className="field">
        <label>{m.body}</label>
        <MarkdownEditor ref={editor} initialMarkdown={course?.body ?? ""} label={m.body} locale={locale} />
      </div>
      <div className="field">
        <span className="label">{m.files}</span>
        <p className="muted">{m.filesHelp(maxMegabytes)}</p>
        <ul className="attendees">
          {files.map((file) => (
            <li key={file.id}>
              <span>
                {file.name} {file.missing ? <span className="muted">{m.missingFile}</span> : null}
              </span>
              <button type="button" className="btn" onClick={() => setFiles(files.filter((item) => item !== file))}>
                {m.remove}
              </button>
            </li>
          ))}
        </ul>
        <label className="btn file-btn">
          {progress === null ? m.chooseFile : m.uploading(progress)}
          <input
            type="file"
            accept={Object.keys(FILE_TYPES).map((type) => `.${type}`).join(",")}
            disabled={progress !== null}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void add(file);
              event.target.value = "";
            }}
          />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" name="required" defaultChecked={course?.required} />
        {m.requiredLabel}
      </label>
      <p className="muted">{m.requiredHelp}</p>
      <div className="field">
        <label htmlFor="course-validity">{m.validity}</label>
        <input id="course-validity" name="validityMonths" type="number" min={1} max={120} defaultValue={course?.validityMonths ?? 12} required />
      </div>
      <div className="field">
        <label htmlFor="course-status">{m.statusLabel}</label>
        <select id="course-status" name="status" defaultValue={course?.status ?? "draft"}>
          {COURSE_STATUSES.map((value) => (
            <option key={value} value={value}>
              {m.status[value]}
            </option>
          ))}
        </select>
      </div>
      <p role="alert">{message}</p>
      <div className="form-actions">
        <button className="btn primary" type="submit" disabled={pending || progress !== null}>
          {confirming ? m.saveAnyway : m.save}
        </button>
        <Link className="btn" href={course ? hrefFor(course.id) : "/training"}>
          {m.cancel}
        </Link>
      </div>
    </form>
  );
}

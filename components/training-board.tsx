"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { useLocale, useMessages } from "@/components/locale";
import { translateError } from "@/src/shared/messages";
import type { RecordSource } from "@/src/shared/training";
import { trainingMessages } from "@/src/shared/training-messages";

type TrainingRosterStatus = "missing" | "satisfied" | "expired";

type TrainingRoster = {
  course: string;
  rows: {
    id: string;
    name: string;
    email: string;
    department: string;
    status: TrainingRosterStatus;
    recordId: string | null;
    source: RecordSource | null;
    completedOn: string | null;
    expiresOn: string | null;
  }[];
  total: number;
  page: number;
  pageSize: number;
  departments: string[];
  summary: { targeted: number; completed: number; incomplete: number; expired: number; rate: number };
};

export function TrainingBoard({ roster, query, courses }: { roster: TrainingRoster; query: { course: string; q: string; status: string; department: string }; courses: { code: string; title: string }[] }) {
  const m = useMessages();
  const locale = useLocale();
  const t = trainingMessages(locale);
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  function go(next: Partial<{ course: string; q: string; status: string; department: string; page: number }>) {
    const params = new URLSearchParams({ course: next.course ?? query.course });
    const q = next.q ?? query.q;
    const status = next.status ?? query.status;
    const department = next.department ?? query.department;
    const page = next.page ?? 1;
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    if (department) params.set("department", department);
    if (page > 1) params.set("page", String(page));
    router.push(`/training?${params}`);
  }

  async function save(userId: string, recordId: string | null, completedOn: string) {
    setPending(true);
    setMessage("");
    const response = await fetch("/api/training", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(recordId ? { id: recordId, completedOn } : { userIds: [userId], courseId: query.course, completedOn }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    setPending(false);
    if (!response.ok) {
      setMessage(translateError(body.error ?? m.registerFailed, locale));
      return;
    }
    router.refresh();
  }

  async function revoke(recordId: string, revokeReason: string) {
    setPending(true);
    setMessage("");
    const response = await fetch("/api/training", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: recordId, revokeReason }) });
    const body = (await response.json().catch(() => ({}))) as { error?: string; activeQualifications?: number };
    setPending(false);
    if (!response.ok) return setMessage(translateError(body.error ?? m.registerFailed, locale));
    setMessage(body.activeQualifications ? `${t.revokedDone}${locale === "ja" ? "" : " "}${t.revokedQualified}` : t.revokedDone);
    router.refresh();
  }

  async function importFile(file: File) {
    setPending(true);
    setMessage("");
    const form = new FormData();
    form.set("file", file);
    form.set("course", query.course);
    const response = await fetch("/api/training/import", { method: "POST", body: form });
    const body = (await response.json().catch(() => ({}))) as { error?: string; count?: number };
    setPending(false);
    if (!response.ok) {
      setMessage(translateError(body.error ?? m.registerFailed, locale));
      return;
    }
    setMessage(m.trainingImported(body.count ?? 0));
    router.refresh();
  }

  const exportParams = new URLSearchParams({ course: query.course });
  if (query.q) exportParams.set("q", query.q);
  if (query.status) exportParams.set("status", query.status);
  if (query.department) exportParams.set("department", query.department);
  const exportHref = `/api/training/export?${exportParams}`;
  const start = roster.total === 0 ? 0 : (roster.page - 1) * roster.pageSize + 1;
  const end = Math.min(roster.total, roster.page * roster.pageSize);

  return (
    <div className="stack">
      <div className="field">
        <label htmlFor="training-course">{t.course}</label>
        <select id="training-course" value={query.course} onChange={(event) => go({ course: event.target.value, page: 1 })}>
          {courses.map((course) => (
            <option key={course.code} value={course.code}>
              {course.title}
            </option>
          ))}
        </select>
      </div>
      <div className="kpi-bar">
        <Kpi label={m.kpiTargeted} value={String(roster.summary.targeted)} active={!query.status} onClick={() => go({ status: "", page: 1 })} />
        <Kpi label={m.trainingSatisfied} value={String(roster.summary.completed)} active={query.status === "satisfied"} onClick={() => go({ status: "satisfied", page: 1 })} />
        <Kpi label={m.trainingMissing} value={String(roster.summary.incomplete)} active={query.status === "missing"} onClick={() => go({ status: "missing", page: 1 })} />
        <Kpi label={m.trainingExpired} value={String(roster.summary.expired)} active={query.status === "expired"} onClick={() => go({ status: "expired", page: 1 })} />
        <Kpi label={m.kpiRate} value={`${roster.summary.rate}%`} active={false} onClick={() => go({ status: "", page: 1 })} />
      </div>

      <form
        key={`${query.q}|${query.status}|${query.department}`}
        className="filters"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          go({ q: String(data.get("q") ?? ""), status: String(data.get("status") ?? ""), department: String(data.get("department") ?? ""), page: 1 });
        }}
      >
        <div className="field grow">
          <label htmlFor="training-q">{m.searchPeople}</label>
          <input id="training-q" name="q" defaultValue={query.q} />
        </div>
        <div className="field">
          <label htmlFor="training-status">{m.filterStatus}</label>
          <select id="training-status" name="status" defaultValue={query.status}>
            <option value="">{m.filterAll}</option>
            <option value="missing">{m.trainingMissing}</option>
            <option value="satisfied">{m.trainingSatisfied}</option>
            <option value="expired">{m.trainingExpired}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="training-department">{m.department}</label>
          <select id="training-department" name="department" defaultValue={query.department}>
            <option value="">{m.filterAll}</option>
            {roster.departments.map((department) => (
              <option key={department} value={department}>
                {department}
              </option>
            ))}
          </select>
        </div>
        <button className="btn" type="submit">
          {m.applyFilters}
        </button>
      </form>

      <div className="heading-row">
        <a className="btn" href={exportHref}>
          {m.exportCsv}
        </a>
        <label className="btn file-btn">
          {m.importTrainingCsv}
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={pending}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importFile(file);
              event.target.value = "";
            }}
          />
        </label>
        <a className="btn" href="/api/training/sample">
          {m.sampleTrainingCsv}
        </a>
        <InfoTip text={m.tipTrainingCsv} />
      </div>

      <p role="status">{message}</p>

      <div className="table-wrap training-table">
        <table>
          <thead>
            <tr>
              <th>{m.person}</th>
              <th>{m.department}</th>
              <th>{m.filterStatus}</th>
              <th>{m.completedOn}</th>
              <th>{m.due}</th>
              <th>{t.sourceLabel}</th>
              <th>{m.recordAction}</th>
            </tr>
          </thead>
          <tbody>
            {roster.rows.map((row) => (
              <tr key={row.id}>
                <td data-label={m.person}>
                  <strong>{row.name}</strong>
                  <div className="muted">{row.email}</div>
                </td>
                <td data-label={m.department}>{row.department || "—"}</td>
                <td data-label={m.filterStatus}>
                  <StatusBadge status={row.status} />
                </td>
                <td data-label={m.completedOn}>{row.completedOn ?? "—"}</td>
                <td data-label={m.due}>{row.expiresOn ?? "—"}</td>
                <td data-label={t.sourceLabel}>{row.source ? t.source[row.source] : "—"}</td>
                <td data-label={m.recordAction}>
                  {row.status === "missing" ? (
                    <button className="btn" type="button" disabled={pending} onClick={() => void save(row.id, null, tokyoToday())}>
                      {m.markComplete}
                    </button>
                  ) : (
                    <>
                      <RowEditor
                        disabled={pending}
                        completedOn={row.completedOn ?? ""}
                        label={m.updateRecord}
                        onSave={(completedOn) => void save(row.id, row.recordId, completedOn)}
                      />
                      <RevokeForm disabled={pending} onRevoke={(reason) => void revoke(row.recordId!, reason)} />
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="heading-row">
        <span className="muted">{m.pageRange(start, end, roster.total)}</span>
        <button className="btn" type="button" disabled={roster.page <= 1} onClick={() => go({ page: roster.page - 1 })}>
          {m.previousPage}
        </button>
        <button className="btn" type="button" disabled={end >= roster.total} onClick={() => go({ page: roster.page + 1 })}>
          {m.nextPage}
        </button>
      </div>
    </div>
  );
}

function tokyoToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function Kpi({ label, value, active, onClick }: { label: string; value: string; active: boolean; onClick: () => void }) {
  return (
    <button className="kpi" type="button" aria-pressed={active} onClick={onClick}>
      <strong>{value}</strong>
      <span>{label}</span>
    </button>
  );
}

function StatusBadge({ status }: { status: TrainingRosterStatus }) {
  const m = useMessages();
  const label = status === "satisfied" ? m.trainingSatisfied : status === "expired" ? m.trainingExpired : m.trainingMissing;
  return (
    <span className={`status-badge ${status}`}>
      <Icon name={status === "satisfied" ? "check" : "warning"} />
      {label}
    </span>
  );
}

function RevokeForm({ disabled, onRevoke }: { disabled: boolean; onRevoke: (reason: string) => void }) {
  const t = trainingMessages(useLocale());
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (!open) {
    return (
      <button className="btn" type="button" onClick={() => setOpen(true)}>
        {t.revoke}
      </button>
    );
  }
  return (
    <span className="row-editor">
      <input autoFocus aria-label={t.revokeReason} placeholder={t.revokeReason} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
      <button className="btn danger" type="button" disabled={disabled || !reason.trim()} onClick={() => onRevoke(reason)}>
        {t.revoke}
      </button>
    </span>
  );
}

function RowEditor({
  completedOn,
  label,
  disabled,
  onSave,
}: {
  completedOn: string;
  label: string;
  disabled: boolean;
  onSave: (completedOn: string) => void;
}) {
  const m = useMessages();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(completedOn);
  if (!open) {
    return (
      <button className="btn" type="button" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }
  return (
    <span className="row-editor">
      <input type="date" aria-label={m.completedOn} value={value} onChange={(event) => setValue(event.target.value)} />
      <button className="btn primary" type="button" disabled={disabled || !value} onClick={() => onSave(value)}>
        {m.recordAction}
      </button>
    </span>
  );
}

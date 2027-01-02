"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { InfoTip } from "@/components/info-tip";
import { useLocale } from "@/components/locale";
import { uploadRequestFile, type Upload } from "@/components/upload-file";
import { filesOfField, urlsOf, type FieldValue, type ProjectChoice } from "@/src/shared/form-values";
import type { LocalizedFormView } from "@/src/shared/form-ui";
import { isLicenseExpression, joinLicense, LICENSE_CHOICES, type LicenseJoin } from "@/src/shared/license-expression";
import { translateError } from "@/src/shared/messages";
import { requestMessages } from "@/src/shared/request-messages";
import { FILE_TYPES } from "@/src/shared/training";

export type FormView = LocalizedFormView;
export type FormValues = Record<string, FieldValue>;
/** The demo replaces the upload and the way to the registration. */
export type FormTools = { projects: ProjectChoice[]; upload?: Upload; openRegistration?: () => void };

/** A function, when the update depends on the value at the time that an upload ends. */
type FieldUpdate = FieldValue | ((current: FieldValue | undefined) => FieldValue);

export function withUpdate(values: FormValues, key: string, value: FieldUpdate): FormValues {
  return { ...values, [key]: typeof value === "function" ? value(values[key]) : value };
}

type FieldProps = { id: string; label: string; value: FieldValue | undefined; disabled?: boolean; onChange: (value: FieldValue) => void };

const REGISTER = "register";
/** The choice of a project fills these values, and a form can leave them out of its order. */
const PROJECT_VALUES = ["projectRef", "repositoryUrl"];

function hiddenKeys(ui: FormView): string[] {
  return ui.order.some((key) => ui.fields[key]?.widget === "project") ? PROJECT_VALUES.filter((key) => !ui.order.includes(key)) : [];
}

export function shownKeys(ui: FormView): string[] {
  return ui.order.filter((key) => ui.fields[key] && ui.fields[key].later !== "only");
}

function UrlsField({ id, label, value, disabled, onChange }: FieldProps) {
  const t = requestMessages(useLocale());
  const urls = Array.isArray(value) ? (value as string[]) : [];
  const shown = urls.length > 0 ? urls : [""];
  return (
    <>
      {shown.map((url, index) => (
        <div className="input-row" key={index}>
          <input id={index === 0 ? id : `${id}-${index}`} aria-label={index === 0 ? undefined : t.urlOf(label, index + 1)} type="text" inputMode="url" placeholder="https://" maxLength={300} value={url} disabled={disabled} onChange={(event) => onChange(shown.map((item, at) => (at === index ? event.target.value : item)))} />
          {shown.length > 1 ? (
            <button type="button" className="btn" aria-label={`${t.remove}: ${t.urlOf(label, index + 1)}`} disabled={disabled} onClick={() => onChange(shown.filter((_, at) => at !== index))}>
              {t.remove}
            </button>
          ) : null}
        </div>
      ))}
      <div>
        <button type="button" className="btn" disabled={disabled || shown.length >= 20} onClick={() => onChange([...shown, ""])}>
          {t.addUrl}
        </button>
      </div>
    </>
  );
}

function LicenseField({ id, value, disabled, onChange }: FieldProps) {
  const t = requestMessages(useLocale());
  const [join, setJoin] = useState<LicenseJoin>("OR");
  const text = String(value ?? "");
  const option = (item: string) => <option key={item} value={item}>{item}</option>;
  return (
    <>
      <input id={id} type="text" maxLength={300} value={text} disabled={disabled} placeholder="Apache-2.0 OR MIT" onChange={(event) => onChange(event.target.value)} />
      <div className="input-row">
        {text.trim() ? (
          <select aria-label={t.join} value={join} disabled={disabled} onChange={(event) => setJoin(event.target.value as LicenseJoin)}>
            {(["OR", "AND", "WITH"] as const).map((item) => (
              <option key={item} value={item}>{t.joins[item]}</option>
            ))}
          </select>
        ) : null}
        <select aria-label={text.trim() && join === "WITH" ? t.pickException : t.pickLicense} value="" disabled={disabled} onChange={(event) => onChange(joinLicense(text, join, event.target.value))}>
          <option value="">{text.trim() && join === "WITH" ? t.pickException : t.pickLicense}</option>
          {text.trim() && join === "WITH" ? (
            LICENSE_CHOICES.exceptions.map(option)
          ) : (
            <>
              <optgroup label={t.common}>{LICENSE_CHOICES.common.map(option)}</optgroup>
              <optgroup label={t.all}>{LICENSE_CHOICES.all.map(option)}</optgroup>
            </>
          )}
        </select>
      </div>
      {text.trim() && !isLicenseExpression(text) ? <span className="help" role="status">{t.notSpdx}</span> : null}
    </>
  );
}

function ProjectField({ id, name, projectRef, approvedOnly, tools, disabled, onPick }: { id: string; name: string; projectRef: string; approvedOnly?: boolean; tools: FormTools; disabled?: boolean; onPick: (choice: ProjectChoice | null) => void }) {
  const t = requestMessages(useLocale());
  const router = useRouter();
  // A project that the user registers in another tab appears when the user comes back.
  useEffect(() => {
    if (tools.openRegistration) return;
    const refresh = () => router.refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [router, tools.openRegistration]);
  const choices = tools.projects.filter((item) => !approvedOnly || item.usable);
  const chosen = choices.find((item) => item.ref === projectRef);
  const unlisted = !chosen && name;
  return (
    <>
      <select
        id={id}
        value={chosen?.ref ?? (unlisted ? "unlisted" : "")}
        disabled={disabled}
        onChange={(event) => {
          if (event.target.value !== REGISTER) onPick(choices.find((item) => item.ref === event.target.value) ?? null);
          else if (tools.openRegistration) tools.openRegistration();
          else window.open("/applications/new?type=project_registration", "_blank", "noopener");
        }}
      >
        <option value="">{t.chooseProject}</option>
        {unlisted ? <option value="unlisted" disabled>{t.currentProject(name)}</option> : null}
        {choices.map((item) => (
          <option key={item.ref} value={item.ref}>
            {item.name}
            {t.projectStatus[item.status] ? ` (${t.projectStatus[item.status]})` : ""}
          </option>
        ))}
        <option value={REGISTER}>{t.notInList}</option>
      </select>
      {chosen && (chosen.status === "candidate" || chosen.status === "requested") ? <span className="help" role="status">{t.provisional}</span> : null}
      {chosen ? <span className="help wrap-anywhere">{chosen.urls.join(" · ")}</span> : null}
    </>
  );
}

export function FilePicker({ id, disabled, upload = uploadRequestFile, onAdded }: { id: string; disabled?: boolean; upload?: Upload; onAdded: (file: { id: string; name: string; size: number }) => Promise<void> | void }) {
  const locale = useLocale();
  const t = requestMessages(locale);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  async function add(list: FileList | null) {
    setError("");
    for (const file of Array.from(list ?? [])) {
      setProgress(t.uploading(file.name, 0));
      const sent = await upload(file, (percent) => setProgress(t.uploading(file.name, percent)));
      if (!sent.file) {
        setError(sent.error ? translateError(sent.error, locale) : t.uploadFailed);
        break;
      }
      await onAdded({ id: sent.file.id, name: sent.file.name, size: sent.file.size });
    }
    setProgress("");
  }
  return (
    <>
      <input id={id} type="file" multiple accept={Object.keys(FILE_TYPES).map((type) => `.${type}`).join(",")} disabled={disabled || Boolean(progress)} onChange={(event) => { const input = event.target; void add(input.files).finally(() => { input.value = ""; }); }} />
      <span className="help">{t.fileTypes}</span>
      {progress ? <span role="status">{progress}</span> : null}
      {error ? <span className="error" role="alert">{error}</span> : null}
    </>
  );
}

function FilesField({ id, value, disabled, upload, template, onAdd, onRemove }: { id: string; value: FieldValue | undefined; disabled?: boolean; upload?: Upload; template?: string; onAdd: (file: { id: string; name: string; size: number }) => void; onRemove: (id: string) => void }) {
  const t = requestMessages(useLocale());
  return (
    <>
      {template ? <a href={template} download>{t.template}</a> : null}
      {filesOfField(value).map((file) => (
        <div className="input-row" key={file.id}>
          <span className="wrap-anywhere">{file.name}</span>
          <button type="button" className="btn" aria-label={`${t.remove}: ${file.name}`} disabled={disabled} onClick={() => onRemove(file.id)}>
            {t.remove}
          </button>
        </div>
      ))}
      <FilePicker id={id} disabled={disabled} upload={upload} onAdded={onAdd} />
    </>
  );
}

export function DynamicForm({
  ui,
  values,
  errors,
  disabled,
  tools,
  onChange,
}: {
  ui: FormView;
  values: FormValues;
  errors: Record<string, string>;
  disabled?: boolean;
  tools: FormTools;
  onChange: (key: string, value: FieldUpdate) => void;
}) {
  return (
    <div className="stack">
      {shownKeys(ui).map((key) => {
        const field = ui.fields[key];
        if (!field) return null;
        const error = errors[key];
        const value = values[key];
        if (field.widget === "checkbox") {
          return (
            <label className="check" key={key}>
              <input
                type="checkbox"
                checked={value === true}
                disabled={disabled}
                onChange={(event) => onChange(key, event.target.checked)}
              />
              {field.label}
              {field.help ? <InfoTip text={field.help} /> : null}
            </label>
          );
        }
        return (
          <div className="field" key={key}>
            <label className="heading-row" htmlFor={key}>
              {field.label}
              {field.help ? <InfoTip text={field.help} /> : null}
            </label>
            {field.widget === "urls" ? (
              <UrlsField id={key} label={field.label} value={value} disabled={disabled} onChange={(next) => onChange(key, next)} />
            ) : field.widget === "license" ? (
              <LicenseField id={key} label={field.label} value={value} disabled={disabled} onChange={(next) => onChange(key, next)} />
            ) : field.widget === "project" ? (
              <ProjectField
                id={key}
                name={String(value ?? "")}
                projectRef={String(values.projectRef ?? "")}
                approvedOnly={field.approvedOnly}
                tools={tools}
                disabled={disabled}
                onPick={(choice) => {
                  onChange(key, choice?.name ?? "");
                  onChange("projectRef", choice?.ref ?? "");
                  onChange("repositoryUrl", choice?.urls ?? []);
                }}
              />
            ) : field.widget === "files" ? (
              <FilesField
                id={key}
                value={value}
                disabled={disabled}
                upload={tools.upload}
                template={field.template}
                onAdd={(file) => onChange(key, (current) => [...filesOfField(current), file])}
                onRemove={(id) => onChange(key, (current) => filesOfField(current).filter((file) => file.id !== id))}
              />
            ) : field.widget === "textarea" ? (
              <textarea
                id={key}
                value={String(value ?? "")}
                placeholder={field.placeholder}
                disabled={disabled}
                maxLength={4000}
                onChange={(event) => onChange(key, event.target.value)}
              />
            ) : field.widget === "select" || field.widget === "currency" ? (
              <select
                id={key}
                value={String(value ?? "")}
                disabled={disabled}
                onChange={(event) => onChange(key, event.target.value)}
              >
                {(field.options ?? []).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={key}
                type={field.widget === "number" ? "number" : field.widget === "date" ? "date" : "text"}
                value={String(value ?? "")}
                placeholder={field.placeholder}
                disabled={disabled}
                min={field.widget === "number" ? 0 : undefined}
                step={field.widget === "number" ? "any" : undefined}
                maxLength={field.widget === "text" ? 300 : undefined}
                onChange={(event) => onChange(key, event.target.value)}
              />
            )}
            {error ? <span className="error">{error}</span> : null}
          </div>
        );
      })}
    </div>
  );
}

export function defaultValues(ui: FormView): FormValues {
  const values: FormValues = {};
  for (const key of shownKeys(ui)) {
    const { widget, initial, options } = ui.fields[key];
    if (widget === "checkbox") values[key] = false;
    else if (widget === "urls" || widget === "files") values[key] = [];
    else if (widget === "select" || widget === "currency") values[key] = initial ?? options?.[0]?.value ?? "";
    else values[key] = "";
  }
  return values;
}

function isSame(widget: string, value: FieldValue): boolean {
  if (widget === "checkbox") return typeof value === "boolean";
  return widget === "urls" || widget === "files" ? Array.isArray(value) : typeof value === "string";
}

export function fittingValues(ui: FormView, values: FormValues): FormValues {
  const fitted = defaultValues(ui);
  for (const key of shownKeys(ui)) {
    const { options, widget } = ui.fields[key];
    if (key in values && isSame(widget, values[key]) && (!options || options.some((option) => option.value === values[key]))) fitted[key] = values[key];
  }
  for (const key of hiddenKeys(ui)) if (key in values) fitted[key] = values[key];
  return fitted;
}

export function savedValues(ui: FormView, data: Record<string, unknown>): FormValues {
  const values = defaultValues(ui);
  for (const key of shownKeys(ui)) {
    const raw = data[key];
    const { widget } = ui.fields[key];
    if (widget === "checkbox") values[key] = raw === true;
    else if (widget === "urls") values[key] = urlsOf(data, key);
    else if (widget === "files") values[key] = filesOfField(raw);
    else values[key] = raw == null ? "" : String(raw);
  }
  for (const key of hiddenKeys(ui)) values[key] = key === "projectRef" ? String(data[key] ?? "") : urlsOf(data, key);
  return values;
}

export function toPayload(ui: FormView, values: FormValues): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const key of [...shownKeys(ui), ...hiddenKeys(ui)]) {
    const raw = values[key];
    const widget = ui.fields[key]?.widget;
    if (widget === "checkbox") {
      data[key] = raw === true;
    } else if (Array.isArray(raw)) {
      const kept = widget === "files" ? raw : (raw as string[]).map((url) => url.trim()).filter(Boolean);
      if (kept.length > 0) data[key] = kept;
    } else if (widget === "number") {
      if (raw !== "" && raw != null) data[key] = Number(raw);
    } else {
      const text = String(raw ?? "").trim();
      if (text) data[key] = text;
    }
  }
  return data;
}

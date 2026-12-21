"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { InfoTip } from "@/components/info-tip";

export type FormView = {
  order: string[];
  fields: Record<
    string,
    {
      label: string;
      widget: string;
      placeholder?: string;
      help?: string;
      options?: { value: string; label: string }[];
    }
  >;
};

export function DynamicForm({
  ui,
  values,
  errors,
  disabled,
  onChange,
}: {
  ui: FormView;
  values: Record<string, string | boolean>;
  errors: Record<string, string>;
  disabled?: boolean;
  onChange: (key: string, value: string | boolean) => void;
}) {
  return (
    <div className="stack">
      {ui.order.map((key) => {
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
            {field.widget === "textarea" ? (
              <textarea
                id={key}
                value={String(value ?? "")}
                placeholder={field.placeholder}
                disabled={disabled}
                maxLength={4000}
                onChange={(event) => onChange(key, event.target.value)}
              />
            ) : field.widget === "select" ? (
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
                max={field.widget === "number" ? 1000 : undefined}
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

export function defaultValues(ui: FormView): Record<string, string | boolean> {
  const values: Record<string, string | boolean> = {};
  for (const key of ui.order) {
    const field = ui.fields[key];
    if (!field) continue;
    if (field.widget === "checkbox") values[key] = false;
    else if (field.widget === "select") values[key] = field.options?.[0]?.value ?? "";
    else values[key] = "";
  }
  return values;
}

export function toPayload(ui: FormView, values: Record<string, string | boolean>): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const key of ui.order) {
    const field = ui.fields[key];
    const raw = values[key];
    if (!field) continue;
    if (field.widget === "checkbox") {
      data[key] = raw === true;
      continue;
    }
    if (field.widget === "number") {
      if (raw === "" || raw == null) continue;
      data[key] = Number(raw);
      continue;
    }
    const text = String(raw ?? "").trim();
    if (text) data[key] = text;
  }
  return data;
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Ajv, { type ErrorObject } from "ajv";
import { filesOfField, urlsOf } from "../shared/form-values";
import { AppError } from "./errors";
import { textOf } from "../shared/text";
import type { FormSnapshot } from "./types";

function fieldLabel(form: FormSnapshot, key: string): string {
  return textOf(form.ui.fields[key]?.label, "ja", key);
}

const ajv = new Ajv({ allErrors: true, strict: false });
const compiled = new Map<string, ReturnType<Ajv["compile"]>>();

export type FieldErrors = Record<string, string>;

export function normalizeFormData(form: FormSnapshot, input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AppError("入力内容が不正です", 400, "validation");
  }
  const source = input as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  for (const key of form.ui.order) {
    const hint = form.ui.fields[key];
    const property = form.schema.properties[key];
    if (!hint || !property) continue;
    const raw = source[key];
    if (hint.widget === "checkbox") {
      data[key] = raw === true || raw === "true" || raw === "on" || raw === 1;
      continue;
    }
    if (raw === undefined || raw === null) continue;
    if (hint.widget === "urls") {
      const urls = urlsOf(source, key);
      if (urls.length > 0) data[key] = urls;
      continue;
    }
    if (hint.widget === "files") {
      const files = filesOfField(raw);
      if (files.length > 0 && hint.later !== "only") data[key] = files;
      continue;
    }
    if (typeof raw === "object") throw new AppError("入力内容が不正です", 400, "validation");
    if (hint.widget === "number") {
      if (raw === "") continue;
      const numeric = typeof raw === "number" ? raw : Number(String(raw).trim());
      if (!Number.isFinite(numeric)) {
        throw new AppError(`${fieldLabel(form, key)}は数値で入力してください`, 400, "validation", { fields: { [key]: `${fieldLabel(form, key)}は数値で入力してください` } });
      }
      data[key] = numeric;
      continue;
    }
    const text = String(raw).trim();
    if (!text) continue;
    if (hint.widget === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      throw new AppError(`${fieldLabel(form, key)}は日付で入力してください`, 400, "validation", { fields: { [key]: `${fieldLabel(form, key)}は日付で入力してください` } });
    }
    data[key] = text;
  }
  // The address of a project comes from the choice, so a form can leave the field out.
  if (usesProjectChoice(form)) {
    if (typeof source.projectRef === "string" && source.projectRef) data.projectRef = source.projectRef;
    if (!form.ui.order.includes("repositoryUrl") && urlsOf(source, "repositoryUrl").length > 0) data.repositoryUrl = urlsOf(source, "repositoryUrl");
  }
  return data;
}

export function usesProjectChoice(form: FormSnapshot): boolean {
  return Object.values(form.ui.fields).some((field) => field.widget === "project");
}

export function compileForm(form: FormSnapshot): ReturnType<Ajv["compile"]> {
  const key = JSON.stringify(form.schema);
  const validate = compiled.get(key) ?? ajv.compile(form.schema);
  compiled.set(key, validate);
  return validate;
}

export function validateForSubmit(form: FormSnapshot, data: Record<string, unknown>): void {
  const validate = compileForm(form);
  if (validate(data)) return;
  const fields = fieldErrors(form, validate.errors ?? []);
  const message = Object.values(fields)[0] ?? "入力内容を確認してください";
  throw new AppError(message, 400, "validation", { fields });
}

function fieldErrors(form: FormSnapshot, errors: ErrorObject[]): FieldErrors {
  const fields: FieldErrors = {};
  for (const error of errors) {
    if (error.keyword === "required") {
      const missing = String((error.params as { missingProperty?: string }).missingProperty ?? "");
      fields[missing] = `${labelOf(form, missing)}を入力してください`;
      continue;
    }
    const field = error.instancePath.split("/")[1] ?? "";
    if (!field || fields[field]) continue;
    const label = labelOf(form, field);
    if (error.keyword === "minItems") fields[field] = `${label}を入力してください`;
    else if (error.keyword === "maxItems") fields[field] = `${label}が多すぎます`;
    else if (error.keyword === "minLength") fields[field] = `${label}を入力してください`;
    else if (error.keyword === "maxLength") fields[field] = `${label}が長すぎます`;
    else if (error.keyword === "enum") fields[field] = `${label}を選んでください`;
    else if (error.keyword === "type" || error.keyword === "minimum" || error.keyword === "maximum") {
      fields[field] = `${label}の値が正しくありません`;
    } else fields[field] = `${label}を確認してください`;
  }
  return fields;
}

function labelOf(form: FormSnapshot, key: string): string {
  return textOf(form.ui.fields[key]?.label, "ja", key);
}

export function displayValue(form: FormSnapshot, key: string, value: unknown, locale: "ja" | "en" = "ja"): string {
  const hint = form.ui.fields[key];
  if (!hint) return value == null ? "" : String(value);
  if (hint.widget === "checkbox") return value === true ? (locale === "en" ? "Yes" : "はい") : locale === "en" ? "No" : "いいえ";
  if (value == null || value === "") return "—";
  if (Array.isArray(value)) return value.map((item) => (typeof item === "string" ? item : String((item as { name?: unknown }).name ?? ""))).join("\n") || "—";
  const option = hint.options?.find((item) => item.value === value);
  if (option) return textOf(option.label, locale, option.value);
  return String(value);
}

export type FieldDiff = { field: string; label: string; before: string; after: string };

export function diffData(form: FormSnapshot, before: Record<string, unknown>, after: Record<string, unknown>): FieldDiff[] {
  const keys = form.ui.order.filter((key) => displayValue(form, key, before[key]) !== displayValue(form, key, after[key]));
  return keys.map((key) => ({
    field: key,
    label: textOf(form.ui.fields[key]?.label, "ja", key),
    before: displayValue(form, key, before[key]),
    after: displayValue(form, key, after[key]),
  }));
}

export function titleFrom(data: Record<string, unknown>): string {
  const title = typeof data.title === "string" ? data.title.trim() : "";
  return title.slice(0, 120) || "（無題）";
}

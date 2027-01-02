// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export type FileRef = { id: string; name: string; size: number };

export type FieldValue = string | boolean | string[] | FileRef[];

export type ProjectChoice = { ref: string; name: string; urls: string[]; status: "approved" | "rereview" | "candidate" | "requested"; usable: boolean };

/** A form that an organization wrote can still hold one address as text. */
export function urlsOf(data: Record<string, unknown>, key: string): string[] {
  const value = data[key];
  const list: unknown[] = Array.isArray(value) ? value : [value];
  return list.flatMap((item) => (typeof item === "string" && item.trim() ? [item.trim()] : []));
}

export function filesOfField(value: unknown): FileRef[] {
  return Array.isArray(value) ? value.filter((item): item is FileRef => typeof item === "object" && item !== null && typeof (item as FileRef).id === "string") : [];
}

/** The applicant confirms these again for each request. */
const CONFIRMATIONS = ["claDcoConfirmed", "confidentialClear", "copyrightClear", "patentClear", "withinScope"];

/** Files stay with their own request. */
export function copiedValues(data: Record<string, unknown>): Record<string, unknown> {
  const kept = Object.entries(data).filter(([key, value]) => !CONFIRMATIONS.includes(key) && filesOfField(value).length === 0);
  return currentNames(Object.fromEntries(kept));
}

/** Requests from before version 0.3.0 hold the fee in yen. */
export function currentNames(data: Record<string, unknown>): Record<string, unknown> {
  return "feeJpy" in data ? { ...data, fee: data.feeJpy, feeCurrency: "JPY" } : data;
}

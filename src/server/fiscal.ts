// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { StoredSettings } from "./types";

export function currentFiscalYear(now: Date, startMonth: number): number {
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  return month >= startMonth ? year : year - 1;
}

export function fiscalWindow(settings: StoredSettings, now = new Date()) {
  const current = currentFiscalYear(now, settings.fiscalYearStartMonth);
  const oldestEditable = current - settings.retentionYears + 1;
  return {
    current,
    oldestEditable,
    newestLocked: oldestEditable - 1,
  };
}

export function isFiscalYearLocked(fiscalYear: number, settings: StoredSettings, now = new Date()): boolean {
  const current = currentFiscalYear(now, settings.fiscalYearStartMonth);
  return fiscalYear <= current - settings.retentionYears;
}

export function yearChoices(settings: StoredSettings, mode: "edit" | "search", now = new Date()): number[] {
  const window = fiscalWindow(settings, now);
  const years: number[] = [];
  if (mode === "edit") {
    for (let year = window.oldestEditable; year <= window.current + 1; year += 1) years.push(year);
    return years;
  }
  for (let year = window.current + 1; year >= window.current - 8; year -= 1) years.push(year);
  return years;
}

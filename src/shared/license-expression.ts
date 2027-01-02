// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import parse from "spdx-expression-parse";
import exceptions from "spdx-exceptions/index.json";
import licenses from "spdx-license-ids/index.json";

const COMMON = ["Apache-2.0", "MIT", "BSD-2-Clause", "BSD-3-Clause", "ISC", "MPL-2.0", "GPL-2.0-only", "GPL-2.0-or-later", "GPL-3.0-only", "GPL-3.0-or-later", "LGPL-2.1-only", "LGPL-2.1-or-later", "LGPL-3.0-only", "LGPL-3.0-or-later", "AGPL-3.0-only", "AGPL-3.0-or-later", "EPL-2.0", "CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0"];

export const LICENSE_CHOICES = { common: COMMON, all: licenses as string[], exceptions: exceptions as string[] };

export type LicenseJoin = "AND" | "OR" | "WITH";

export function isLicenseExpression(text: string): boolean {
  try {
    parse(text);
    return true;
  } catch {
    return false;
  }
}

/** AND binds more tightly than OR, so an expression with OR needs parentheses before it joins another license with AND. */
export function joinLicense(current: string, join: LicenseJoin, id: string): string {
  const text = current.trim();
  if (!text) return id;
  return `${join === "AND" && / OR /i.test(text) ? `(${text})` : text} ${join} ${id}`;
}

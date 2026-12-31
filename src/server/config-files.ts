// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { LOCALES } from "../shared/locale";

const NOT_OVERRIDABLE = ["settings.yaml", "roles.yaml"];
export const EXPORT_TEMPLATE = path.join("templates", "export.yaml");

type Tree = Record<string, unknown>;

export function orgDirectory(kind: "config" | "content"): string | null {
  const root = process.env.OSPO_ORG_DIR?.trim();
  return root ? path.join(root, kind) : null;
}

function defaultFile(relative: string): string {
  return path.join(process.cwd(), "config", relative);
}

function orgFile(relative: string): string | null {
  const directory = orgDirectory("config");
  const file = directory && path.join(directory, relative);
  return file && existsSync(file) ? file : null;
}

export function replaceableFile(relative: string): string {
  return orgFile(relative) ?? defaultFile(relative);
}

/** A running portal keeps the settings that passed the check at the start, so that saving a broken file cannot stop it. */
const kept = ((globalThis as { ospoSettings?: Map<string, unknown> }).ospoSettings ??= new Map());

export function keepSettings<T>(name: string, read: () => T): T {
  if (process.env.NODE_ENV !== "production") return read();
  if (!kept.has(name)) kept.set(name, read());
  return kept.get(name) as T;
}

export function readDefaultSettings(relative: string): Tree {
  return readTree(defaultFile(relative));
}

export function readMergedSettings(relative: string): Tree {
  return keepSettings(relative, () => {
    const defaults = readDefaultSettings(relative);
    const changes = readOrgSettings(relative);
    return changes ? merge(defaults, changes) : defaults;
  });
}

export function readOrgSettings(relative: string): Tree | null {
  const file = orgFile(relative);
  return file ? readTree(file) : null;
}

export function readReplaceableText(relative: string): string {
  return keepSettings(relative, () => readFileSync(replaceableFile(relative), "utf8"));
}

function readTree(file: string): Tree {
  const value: unknown = parse(readFileSync(file, "utf8")) ?? {};
  if (!isTree(value)) throw new Error("the file must hold keys and values");
  return value;
}

function isTree(value: unknown): value is Tree {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const KINDS: Record<string, string> = { tree: "keys and values", list: "a list", number: "a number", boolean: "true or false", string: "text in quotes" };

function kindOf(value: unknown): string {
  if (Array.isArray(value)) return "list";
  return isTree(value) ? "tree" : typeof value;
}

function merge(defaults: Tree, changes: Tree): Tree {
  const errors = wrongKinds(defaults, changes, "");
  if (errors.length > 0) throw new Error(errors.join("\n"));
  return merged(defaults, changes);
}

function merged(defaults: Tree, changes: Tree): Tree {
  const values = Object.entries(changes).map(([key, value]) => {
    const base = defaults[key];
    return [key, isTree(base) ? merged(base, isTree(value) ? value : {}) : value];
  });
  return { ...defaults, ...Object.fromEntries(values) };
}

function wrongKinds(defaults: Tree, changes: Tree, at: string): string[] {
  return Object.entries(changes).flatMap(([key, value]) => {
    const base = defaults[key];
    // A section with only comments below it reads as null, and changes nothing.
    if (base === undefined || base === null || (isTree(base) && value === null)) return [];
    if (kindOf(base) !== kindOf(value)) return [`${at}${key} must be ${KINDS[kindOf(base)]}`];
    return isTree(base) && isTree(value) ? wrongKinds(base, value, `${at}${key}.`) : [];
  });
}

export const GUIDE_FILE = /^(?:\d+-)?([a-z0-9-]+)\.md$/;

export function orgProblems(): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const file of orgFiles()) {
    const [folder, ...rest] = file.split(path.sep);
    const relative = rest.join(path.sep);
    if (folder === "content") {
      if (rest.length !== 2 || !LOCALES.some((locale) => locale === rest[0]) || !GUIDE_FILE.test(rest[1])) {
        errors.push(`${file}: a guide page needs a name like content/ja/50-policy.md, with lowercase letters, digits, and hyphens`);
      }
    } else if (folder !== "config" || !existsSync(defaultFile(relative))) {
      errors.push(`${file}: the app does not read a file with this name`);
    } else if (NOT_OVERRIDABLE.includes(relative)) {
      errors.push(`${file}: change these values on the settings page, and delete this file`);
    } else if (rest.length === 1 || relative === EXPORT_TEMPLATE) {
      try {
        warnings.push(...unknownKeys(readTree(defaultFile(relative)), readTree(orgFile(relative)!), `${file}: `));
      } catch (error) {
        errors.push(`${file}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  return { errors, warnings };
}

function orgFiles(): string[] {
  const root = process.env.OSPO_ORG_DIR?.trim();
  if (!root) return [];
  const list = (directory: string): string[] =>
    readdirSync(path.join(root, directory)).flatMap((name) => {
      if (name.startsWith(".") || name === "README.md") return [];
      const file = path.join(directory, name);
      return statSync(path.join(root, file)).isDirectory() ? list(file) : [file];
    });
  try {
    return list("");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

function unknownKeys(defaults: Tree, changes: Tree, at: string): string[] {
  return Object.entries(changes).flatMap(([key, value]) => {
    if (!(key in defaults)) return [`${at}${key} is not in the defaults of this version. Check the spelling`];
    const base = defaults[key];
    return isTree(base) && isTree(value) ? unknownKeys(base, value, `${at}${key}.`) : [];
  });
}

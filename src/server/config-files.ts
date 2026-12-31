// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";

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

export function readMergedSettings(relative: string): Tree {
  const defaults = readTree(defaultFile(relative));
  const file = orgFile(relative);
  return file ? merge(defaults, readTree(file), "") : defaults;
}

function readTree(file: string): Tree {
  const value: unknown = parse(readFileSync(file, "utf8")) ?? {};
  if (!isTree(value)) throw new Error("the file must hold keys and values");
  return value;
}

function isTree(value: unknown): value is Tree {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function merge(defaults: Tree, changes: Tree, at: string): Tree {
  const merged = { ...defaults };
  for (const [key, value] of Object.entries(changes)) {
    const base = defaults[key];
    if (isTree(base) !== isTree(value) && base !== undefined) throw new Error(`${at}${key} must ${isTree(base) ? "hold keys and values" : "be one value or a list"}`);
    merged[key] = isTree(base) && isTree(value) ? merge(base, value, `${at}${key}.`) : value;
  }
  return merged;
}

export function orgConfigProblems(): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const directory = orgDirectory("config");
  if (!directory || !existsSync(directory)) return { errors, warnings };
  const files = readdirSync(directory, { recursive: true, encoding: "utf8" }).filter((file) => /\.(ya?ml|json)$/.test(file));
  for (const file of files) {
    const at = `config/${file}: `;
    if (NOT_OVERRIDABLE.includes(file)) errors.push(`${at}change these values on the settings page, and delete this file`);
    else if (!existsSync(defaultFile(file))) errors.push(`${at}the app does not read a file with this name`);
    else if (!file.includes(path.sep) || file === EXPORT_TEMPLATE) {
      try {
        warnings.push(...unknownKeys(readTree(defaultFile(file)), readTree(path.join(directory, file)), at));
      } catch (error) {
        errors.push(at + (error instanceof Error ? error.message : String(error)));
      }
    }
  }
  return { errors, warnings };
}

function unknownKeys(defaults: Tree, changes: Tree, at: string): string[] {
  return Object.entries(changes).flatMap(([key, value]) => {
    if (!(key in defaults)) return [`${at}${key} is not a setting of this version, and is ignored`];
    const base = defaults[key];
    return isTree(base) && isTree(value) ? unknownKeys(base, value, `${at}${key}.`) : [];
  });
}

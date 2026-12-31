// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { manifests, type ModuleFlags, type ModuleId } from "../../modules/manifests";
import { readMergedSettings } from "./config-files";
import { AppError } from "./errors";

const SWITCH: Record<string, boolean> = { on: true, off: false };

export function loadModules(): ModuleFlags {
  const { modules } = readMergedSettings("plugins.yaml") as { modules: ModuleFlags };
  if (process.env.NODE_ENV === "production") return modules;
  const overrides = (process.env.OSPO_MODULES ?? "").split(",").map((part) => part.split("="));
  return { ...modules, ...Object.fromEntries(overrides.filter(([, value]) => value in SWITCH).map(([id, value]) => [id, SWITCH[value]])) };
}

export function checkDependencies(enabled: Record<string, boolean>): void {
  const errors = manifests.flatMap(({ id, dependsOn }) => {
    if (typeof enabled[id] !== "boolean") return [`modules.${id} is missing from the defaults in config/plugins.yaml. Restore that file, and write your changes in org/config/plugins.yaml`];
    return dependsOn.filter((other) => enabled[id] && !enabled[other]).map((other) => `the module ${id} needs ${other}. Turn both on, or turn ${id} off`);
  });
  if (errors.length > 0) throw new Error(errors.join("\n"));
}

export function moduleEnabled(id: ModuleId): boolean {
  return loadModules()[id];
}

export function requireModule(id: ModuleId): void {
  if (!moduleEnabled(id)) throw new AppError("見つかりません", 404, "not_found");
}

export function inDisabledModule(href: string): boolean {
  const path = href.toLowerCase().split(/[?#]/, 1)[0];
  const owners = manifests.filter(({ paths }) => paths.some((prefix) => path === prefix || path.startsWith(`${prefix}/`)));
  return owners.length > 0 && owners.every(({ id }) => !moduleEnabled(id));
}

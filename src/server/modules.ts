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
  for (const { id, dependsOn } of manifests) {
    const missing = dependsOn.find((other) => enabled[id] && !enabled[other]);
    if (missing) throw new Error(`the module ${id} needs ${missing}. Turn both on, or turn ${id} off`);
  }
}

export function moduleEnabled(id: ModuleId): boolean {
  return loadModules()[id];
}

export function requireModule(id: ModuleId): void {
  if (!moduleEnabled(id)) throw new AppError("見つかりません", 404, "not_found");
}

export function inDisabledModule(href: string): boolean {
  const path = href.toLowerCase().split(/[?#]/, 1)[0];
  const owner = manifests.find(({ paths }) => paths.some((prefix) => path === prefix || path.startsWith(`${prefix}/`)));
  return owner !== undefined && !moduleEnabled(owner.id);
}

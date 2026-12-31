// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { manifest as blog } from "./blog/manifest";
import { manifest as library } from "./library/manifest";
import { builtin } from "./builtin";
import { external } from "./external";
import type { ExternalManifest, FolderManifest, ModuleManifest } from "./types";

const all = [...builtin, ...external] as const;

export type ModuleId = (typeof all)[number]["id"];
export type ModuleFlags = Record<ModuleId, boolean>;
export const manifests: readonly (ModuleManifest & { id: ModuleId })[] = all;
export const externalManifests: readonly (ExternalManifest & { id: ModuleId })[] = external;
export const folderManifests: readonly (FolderManifest & { id: ModuleId })[] = [blog, library, ...external];
export const ALL_MODULES = Object.fromEntries(manifests.map(({ id }) => [id, true])) as Readonly<ModuleFlags>;

type RouteKind = "pages" | "api";

const BASE = { pages: "/m", api: "/api/m" } as const;

const routesOf = (manifest: FolderManifest, kind: RouteKind) => (kind === "pages" ? manifest.pages : manifest.apiRoutes);

export function moduleRewrites(): { source: string; destination: string }[] {
  const rewrites = (["pages", "api"] as const).flatMap((kind) =>
    folderManifests.flatMap((manifest) =>
      routesOf(manifest, kind).map((source, index) => ({ source, destination: dispatchPath(kind, manifest.id, index, namesIn(source)) })),
    ),
  );
  // The first match wins, so /blog/new must come before /blog/:slug.
  return rewrites.sort((a, b) => namesIn(a.source).length - namesIn(b.source).length);
}

function dispatchPath(kind: RouteKind, id: string, index: number, values: string[]): string {
  return [BASE[kind], id, index, ...values].join("/");
}

export function routeOf(kind: RouteKind, [id, index, ...values]: string[]): { id: ModuleId; route: string; params: Record<string, string> } | null {
  const manifest = folderManifests.find((item) => item.id === id);
  const route = manifest && routesOf(manifest, kind)[Number(index)];
  if (!manifest || !route) return null;
  return { id: manifest.id, route, params: Object.fromEntries(namesIn(route).map((name, at) => [name.slice(1), values[at] ?? ""])) };
}

function namesIn(route: string): string[] {
  return route.match(/:\w+/g) ?? [];
}

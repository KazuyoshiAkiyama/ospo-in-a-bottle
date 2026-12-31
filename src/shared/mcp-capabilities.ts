// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Area, Capability } from "./capabilities";
import type { ModuleFlags, ModuleId } from "../../modules/manifests";

type McpArea = { id: Area; module?: ModuleId; read: readonly Capability[]; write: readonly Capability[] };

export const MCP_AREAS: readonly McpArea[] = [
  {
    id: "application",
    module: "requests",
    read: ["application.read.own", "application.read.team", "application.read.all"],
    write: ["application.create", "events.apply"],
  },
  { id: "project", module: "requests", read: ["project.read"], write: [] },
  { id: "training", module: "requests", read: ["training.read.own"], write: [] },
  { id: "ticket", read: ["ticket.read.own", "ticket.read.all"], write: ["ticket.create"] },
  { id: "events", module: "events", read: ["events.read"], write: [] },
  { id: "cfp", module: "events", read: [], write: ["cfp.write.own"] },
  { id: "blog", module: "articles", read: ["blog.read"], write: ["blog.write"] },
  { id: "library", module: "articles", read: ["library.read"], write: ["library.write"] },
  { id: "community", module: "community", read: ["community.read"], write: [] },
];

export const MCP_READ: readonly Capability[] = MCP_AREAS.flatMap((area) => area.read);
export const MCP_WRITE: readonly Capability[] = MCP_AREAS.flatMap((area) => area.write);

export function grantableAreas(held: ReadonlySet<Capability>, modules: ModuleFlags): McpArea[] {
  return MCP_AREAS.filter((area) => !area.module || modules[area.module])
    .map((area) => ({ ...area, read: area.read.filter((id) => held.has(id)), write: area.write.filter((id) => held.has(id)) }))
    .filter((area) => area.read.length + area.write.length > 0);
}

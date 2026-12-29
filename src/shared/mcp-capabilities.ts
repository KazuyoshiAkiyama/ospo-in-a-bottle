// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Area, Capability } from "./capabilities";
import { FEATURE_KEYS, type FeatureFlags } from "./features";

type McpArea = { id: Area; read: readonly Capability[]; write: readonly Capability[] };

/** Everything an MCP token can ever hold. Approving, submitting, publishing, mailing, administration, and deleting stay out. */
export const MCP_AREAS: readonly McpArea[] = [
  {
    id: "application",
    read: ["application.read.own", "application.read.team", "application.read.all"],
    write: ["application.create", "events.apply"],
  },
  { id: "project", read: ["project.read"], write: [] },
  { id: "training", read: ["training.read.own"], write: [] },
  { id: "ticket", read: ["ticket.read.own"], write: ["ticket.create"] },
  { id: "events", read: ["events.read"], write: [] },
  { id: "cfp", read: [], write: ["cfp.write.own"] },
  { id: "blog", read: ["blog.read"], write: ["blog.write"] },
  { id: "library", read: ["library.read"], write: ["library.write"] },
  { id: "community", read: ["community.read"], write: [] },
];

export const MCP_READ: readonly Capability[] = MCP_AREAS.flatMap((area) => area.read);
export const MCP_WRITE: readonly Capability[] = MCP_AREAS.flatMap((area) => area.write);

/** The areas and permissions this person can give to a new token. */
export function grantableAreas(held: ReadonlySet<Capability>, features: FeatureFlags): McpArea[] {
  return MCP_AREAS.filter((area) => FEATURE_KEYS.every((key) => key !== area.id || features[key]))
    .map((area) => ({ ...area, read: area.read.filter((id) => held.has(id)), write: area.write.filter((id) => held.has(id)) }))
    .filter((area) => area.read.length + area.write.length > 0);
}

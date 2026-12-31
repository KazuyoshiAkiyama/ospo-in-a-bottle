"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { Icon, type IconName } from "@/components/icons";
import { useLocale, useMessages } from "@/components/locale";
import { AREAS, CAPABILITIES, type Area, type Capability, type HeldPermission } from "@/src/shared/capabilities";
import { formatDate } from "@/src/shared/format";

const AREA_ICONS: Partial<Record<Area, IconName>> = {
  application: "list",
  approval: "approve",
  training: "training",
  project: "projects",
  qualification: "badge",
  ticket: "inbox",
  events: "events",
  cfp: "speak",
  community: "community",
  blog: "notes",
  library: "contribute",
  mcp: "shield",
  amounts: "amounts",
  insight: "warning",
  export: "publish",
  administration: "settings",
  demo: "shield",
};

export const CAPABILITY_GROUPS = AREAS.map((area) => ({ ...area, items: CAPABILITIES.filter((item) => item.area === area.id) }));

export function capabilityLabel(id: Capability, locale: "ja" | "en"): string {
  return CAPABILITIES.find((item) => item.id === id)?.label[locale] ?? id;
}

export function AreaName({ area }: { area: (typeof AREAS)[number] }) {
  const locale = useLocale();
  return (
    <span className="area-name">
      <Icon name={AREA_ICONS[area.id] ?? "list"} />
      {area.label[locale]}
    </span>
  );
}

export function PermissionList({ permissions }: { permissions: HeldPermission[] }) {
  const m = useMessages();
  const locale = useLocale();
  if (permissions.length === 0) return <p className="muted">{m.permissionsNone}</p>;
  return (
    <div className="permission-areas">
      {CAPABILITY_GROUPS.map((area) => {
        const held = area.items.flatMap((item) => permissions.filter((permission) => permission.capability === item.id));
        if (held.length === 0) return null;
        return (
          <section key={area.id}>
            <h4>
              <AreaName area={area} />
            </h4>
            <ul className="permission-list">
              {held.map((item) => (
                <li key={item.capability}>
                  {capabilityLabel(item.capability, locale)}
                  <span className="scope-row">
                    {item.baseline ? <span className="scope-chip">{m.originBaseline}</span> : null}
                    {item.roles.map((label, index) => (
                      <span key={index} className="scope-chip">
                        {label[locale]}
                      </span>
                    ))}
                    {item.grant ? (
                      <span className="scope-chip individual">
                        {item.grant.expiresOn ? m.originGrantUntil(formatDate(item.grant.expiresOn)) : m.originGrant}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

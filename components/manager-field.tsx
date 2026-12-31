"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useMessages } from "@/components/locale";

export type ManagerChoice = { id: string; name: string; department: string };

export function ManagerField({
  managers,
  value,
  disabled,
  onChange,
}: {
  managers: ManagerChoice[];
  value: string;
  disabled: boolean;
  onChange: (id: string) => void;
}) {
  const m = useMessages();
  return (
    <div className="field">
      <label htmlFor="managerId">{m.managerChoice}</label>
      <select id="managerId" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        <option value="">{m.managerUnset}</option>
        {managers.map((manager) => (
          <option key={manager.id} value={manager.id}>
            {manager.department ? `${manager.name} (${manager.department})` : manager.name}
          </option>
        ))}
      </select>
      {managers.length === 0 ? <p className="muted">{m.managerNone}</p> : null}
    </div>
  );
}

export function initialManager(managers: ManagerChoice[], managerId: string | null): string {
  return managers.some((manager) => manager.id === managerId) ? (managerId ?? "") : "";
}

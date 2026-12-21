"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useMemo, useState } from "react";
import { useMessages } from "@/components/locale";

export type NoticePackage = {
  name: string;
  version: string;
  license: string;
  copyright: string;
  group: "app" | "docs";
};

export function LicensesBoard({ packages }: { packages: NoticePackage[] }) {
  const m = useMessages();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<"all" | "app" | "docs">("all");
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return packages.filter((item) => {
      if (group !== "all" && item.group !== group) return false;
      if (!needle) return true;
      return `${item.name} ${item.license} ${item.copyright}`.toLowerCase().includes(needle);
    });
  }, [packages, query, group]);

  return (
    <section className="card" style={{ marginTop: 16 }}>
      <div className="field">
        <label htmlFor="licenseSearch">{m.licensesSearch}</label>
        <input id="licenseSearch" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <div className="checks" role="group" aria-label={m.packageLicense}>
        {(
          [
            ["all", m.licensesAll],
            ["app", m.licensesApp],
            ["docs", m.licensesDocs],
          ] as const
        ).map(([id, label]) => (
          <button key={id} className="btn" type="button" aria-pressed={group === id} onClick={() => setGroup(id)}>
            {label}
          </button>
        ))}
      </div>
      {rows.length === 0 ? <p className="muted">{m.emptyLicenses}</p> : null}
      {rows.length > 0 ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{m.packageName}</th>
                <th>{m.packageVersion}</th>
                <th>{m.packageLicense}</th>
                <th>{m.packageCopyright}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={`${item.group}:${item.name}@${item.version}`}>
                  <td data-label={m.packageName}>{item.name}</td>
                  <td data-label={m.packageVersion}>{item.version}</td>
                  <td data-label={m.packageLicense}>{item.license}</td>
                  <td data-label={m.packageCopyright}>{item.copyright || m.dash}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

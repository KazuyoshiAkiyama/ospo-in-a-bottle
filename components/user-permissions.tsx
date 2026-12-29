"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useRef, useState } from "react";
import { InfoTip } from "@/components/info-tip";
import { useLocale, useMessages } from "@/components/locale";
import { CAPABILITY_GROUPS, capabilityLabel, PermissionList } from "@/components/permission-list";
import { SendResult, useSend } from "@/components/use-send";
import type { UserPermissions } from "@/src/server/role-admin";
import { isCapability, type Capability, type Grant } from "@/src/shared/capabilities";
import { translateError } from "@/src/shared/messages";

export function UserPermissionDetails({ userId, own }: { userId: string; own: Capability[] }) {
  const m = useMessages();
  const locale = useLocale();
  const [data, setData] = useState<UserPermissions | null>(null);
  const [error, setError] = useState("");
  const url = `/api/users/${userId}/capabilities`;

  async function load() {
    setData(null);
    setError("");
    try {
      const response = await fetch(url);
      const payload = (await response.json()) as UserPermissions & { error?: string };
      if (response.ok) setData(payload);
      else setError(translateError(payload.error ?? m.errorTitle, locale));
    } catch {
      setError(m.errorTitle);
    }
  }

  return (
    <details
      className="fold"
      onToggle={(event) => {
        if (event.currentTarget.open) void load();
      }}
    >
      <summary>{m.permissionsOf}</summary>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {!data && !error ? <p className="muted">{m.loading}</p> : null}
      {data ? (
        <div className="stack">
          {own.includes("users.roles.assign") ? (
            <GrantEditor url={url} userId={userId} data={data} own={own} onSaved={setData} />
          ) : null}
          <div>
            <div className="heading-row">
              <h3>{m.permissionsEffective}</h3>
              <InfoTip text={m.permissionsTip} />
            </div>
            <PermissionList permissions={data.permissions} />
          </div>
        </div>
      ) : null}
    </details>
  );
}

function GrantEditor({
  url,
  userId,
  data,
  own,
  onSaved,
}: {
  url: string;
  userId: string;
  data: UserPermissions;
  own: Capability[];
  onSaved: (data: UserPermissions) => void;
}) {
  const m = useMessages();
  const locale = useLocale();
  const { send, result, pending } = useSend();
  const [grants, setGrants] = useState<Grant[]>(data.grants);
  const [picked, setPicked] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const picker = useRef<HTMLSelectElement>(null);
  const offered = (id: Capability) => own.includes(id) && !grants.some((grant) => grant.capability === id);

  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        void send<UserPermissions>(url, "PUT", { grants }, m.grantsSaved).then((saved) => {
          if (!saved) return;
          setGrants(saved.grants);
          onSaved(saved);
        });
      }}
    >
      <div className="heading-row">
        <h3>{m.grantsTitle}</h3>
        <InfoTip text={m.grantsTip} />
      </div>
      {grants.length === 0 ? <p className="muted">{m.grantsNone}</p> : null}
      <ul className="grant-list">
        {grants.map((grant) => {
          const label = capabilityLabel(grant.capability, locale);
          return (
            <li key={grant.capability}>
              <span>{label}</span>
              <span className="row-editor">
                <input
                  type="date"
                  aria-label={`${m.grantEnd}: ${label}`}
                  value={grant.expiresOn ?? ""}
                  onChange={(event) =>
                    setGrants(grants.map((item) => (item === grant ? { ...item, expiresOn: event.target.value || null } : item)))
                  }
                />
                <button
                  className="btn"
                  type="button"
                  aria-label={`${m.grantRemove}: ${label}`}
                  onClick={() => {
                    setGrants(grants.filter((item) => item !== grant));
                    picker.current?.focus();
                  }}
                >
                  {m.grantRemove}
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="filters">
        <div className="field grow">
          <label htmlFor={`grant-${userId}`}>{m.grantPick}</label>
          <select id={`grant-${userId}`} ref={picker} value={picked} onChange={(event) => setPicked(event.target.value)}>
            <option value="">{m.dash}</option>
            {CAPABILITY_GROUPS.map((area) => {
              const items = area.items.filter((item) => offered(item.id));
              return items.length > 0 ? (
                <optgroup key={area.id} label={area.label[locale]}>
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label[locale]}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`grant-end-${userId}`}>{m.grantEnd}</label>
          <input id={`grant-end-${userId}`} type="date" value={endsOn} onChange={(event) => setEndsOn(event.target.value)} />
        </div>
        <button
          className="btn"
          type="button"
          disabled={!picked}
          onClick={() => {
            if (!isCapability(picked)) return;
            setGrants([...grants, { capability: picked, expiresOn: endsOn || null }]);
            setPicked("");
            setEndsOn("");
            picker.current?.focus();
          }}
        >
          {m.add}
        </button>
      </div>
      <SendResult result={result} />
      <button className="btn primary" type="submit" disabled={pending}>
        {m.grantsSave}
      </button>
    </form>
  );
}

"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { useLocale, useMessages } from "@/components/locale";
import { AreaName, CAPABILITY_GROUPS, capabilityLabel } from "@/components/permission-list";
import { SendResult, useSend } from "@/components/use-send";
import type { RoleOption } from "@/src/server/roles";
import type { Capability, RoleContent, RoleDefaults } from "@/src/shared/capabilities";
import { messages } from "@/src/shared/messages";

type Panel = { mode: "create" | "edit" | "reset" | "delete"; role: RoleOption | null };

const EMPTY: RoleContent = { label: { ja: "", en: "" }, capabilities: [] };

export function RoleBoard({ roles, baseline, own }: { roles: RoleOption[]; baseline: Capability[]; own: Capability[] }) {
  const m = useMessages();
  const locale = useLocale();
  const { send, result, pending, clear } = useSend();
  const [panel, setPanel] = useState<Panel | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const createButton = useRef<HTMLButtonElement>(null);

  function open(next: Panel, button: HTMLElement) {
    clear();
    opener.current = button;
    setPanel(next);
  }

  async function submit({ mode, role }: Panel, draft: RoleContent) {
    const url = mode === "create" ? "/api/roles" : `/api/roles/${role?.id}${mode === "reset" ? "/reset" : ""}`;
    const method = { create: "POST", edit: "PUT", reset: "POST", delete: "DELETE" }[mode];
    if (!(await send(url, method, draft, mode === "delete" ? m.roleDeleted : m.roleSaved))) return;
    setPanel(null);
    (mode === "delete" ? createButton : opener).current?.focus();
  }

  const editor = panel ? (
    <RolePanel
      key={`${panel.mode}:${panel.role?.id}`}
      panel={panel}
      baseline={baseline}
      own={own}
      pending={pending}
      onSubmit={(draft) => void submit(panel, draft)}
      onCancel={() => {
        clear();
        setPanel(null);
        opener.current?.focus();
      }}
    >
      <SendResult result={result} />
    </RolePanel>
  ) : null;

  return (
    <section className="card" style={{ marginTop: 16 }}>
      <div className="heading-row">
        <h2>{m.rolesTitle}</h2>
        <InfoTip text={m.rolesTip} />
      </div>
      {panel ? null : <SendResult result={result} />}
      <ul className="role-list">
        {roles.map((role) => {
          const locked = role.capabilities.some((id) => !own.includes(id));
          const action = (mode: Panel["mode"], text: string) => (
            <button
              className={mode === "delete" ? "btn danger" : "btn"}
              type="button"
              disabled={locked && mode !== "create"}
              aria-label={`${text}: ${role.label[locale]}`}
              onClick={(event) => open({ mode, role }, event.currentTarget)}
            >
              {text}
            </button>
          );
          return (
            <li key={role.id}>
              <div className="role-head">
                <span>
                  <strong>{role.label[locale]}</strong>
                  <span className="meta">{m.roleCount(role.capabilities.length)}</span>
                </span>
                <span className="scope-row">
                  <span className="scope-chip">{role.defaults ? m.roleStandard : m.roleCreated}</span>
                  {role.defaults && role.customized ? <span className="scope-chip individual">{m.roleChanged}</span> : null}
                </span>
                <span className="row">
                  {action("edit", m.editUser)}
                  {action("create", m.roleCopy)}
                  {role.defaults && role.customized ? action("reset", m.roleReset) : null}
                  {role.defaults ? null : action("delete", m.delete)}
                </span>
              </div>
              {panel?.role?.id === role.id ? editor : null}
            </li>
          );
        })}
      </ul>
      <button ref={createButton} className="btn" type="button" onClick={(event) => open({ mode: "create", role: null }, event.currentTarget)}>
        {m.roleNew}
      </button>
      {panel && !panel.role ? editor : null}
      <h3>{m.roleTable}</h3>
      <RoleTable roles={roles} baseline={baseline} />
    </section>
  );
}

function RolePanel({
  panel: { mode, role },
  baseline,
  own,
  pending,
  onSubmit,
  onCancel,
  children,
}: {
  panel: Panel;
  baseline: Capability[];
  own: Capability[];
  pending: boolean;
  onSubmit: (draft: RoleContent) => void;
  onCancel: () => void;
  children: React.ReactNode;
}) {
  const m = useMessages();
  const locale = useLocale();
  const heading = useRef<HTMLHeadingElement>(null);
  const before = role ?? EMPTY;
  const [draft, setDraft] = useState<RoleContent>(() => {
    if (!role || mode === "delete") return EMPTY;
    if (mode === "reset") return role.defaults ?? EMPTY;
    if (mode === "edit") return { label: role.label, capabilities: role.capabilities };
    return {
      label: { ja: messages("ja").roleCopyName(role.label.ja), en: messages("en").roleCopyName(role.label.en) },
      capabilities: role.capabilities.filter((id) => own.includes(id)),
    };
  });
  const added = draft.capabilities.filter((id) => !before.capabilities.includes(id));
  const removed = before.capabilities.filter((id) => !draft.capabilities.includes(id));
  const name = role?.label[locale] ?? "";
  const title = mode === "create" ? (role ? `${m.roleCopy}: ${name}` : m.roleNew) : `${{ edit: m.editUser, reset: m.roleReset, delete: m.delete }[mode]}: ${name}`;

  useEffect(() => heading.current?.focus(), []);

  function toggle(id: Capability) {
    const { capabilities } = draft;
    setDraft({ ...draft, capabilities: capabilities.includes(id) ? capabilities.filter((item) => item !== id) : [...capabilities, id] });
  }

  return (
    <form
      className="stack decision-box role-panel"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(draft);
      }}
    >
      <h3 ref={heading} tabIndex={-1}>
        {title}
      </h3>
      {mode === "create" || mode === "edit" ? (
        <>
          <div className="filters">
            {(["ja", "en"] as const).map((key) => (
              <div key={key} className="field grow">
                <label htmlFor={`role-name-${key}`}>{key === "ja" ? m.roleNameJa : m.roleNameEn}</label>
                <input
                  id={`role-name-${key}`}
                  value={draft.label[key]}
                  maxLength={60}
                  required
                  onChange={(event) => setDraft({ ...draft, label: { ...draft.label, [key]: event.target.value } })}
                />
              </div>
            ))}
          </div>
          <div className="permission-areas">
            {CAPABILITY_GROUPS.map((area) => (
              <fieldset key={area.id} className="permission-group">
                <legend>
                  <AreaName area={area} />
                </legend>
                {area.items.map((item) => (
                  <label key={item.id} className="check">
                    <input
                      type="checkbox"
                      checked={draft.capabilities.includes(item.id)}
                      disabled={!own.includes(item.id)}
                      onChange={() => toggle(item.id)}
                    />
                    {item.label[locale]}
                    {baseline.includes(item.id) ? <span className="scope-chip">{m.originBaseline}</span> : null}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        </>
      ) : null}
      <div aria-live="polite">
        <h4>{mode === "create" && role ? m.diffFrom(name) : m.diffTitle}</h4>
        {added.length + removed.length === 0 ? <p className="muted">{m.diffNone}</p> : null}
        <DiffList title={m.diffAdded} sign="+" items={added} />
        <DiffList title={m.diffRemoved} sign="−" items={removed} />
      </div>
      {children}
      <div className="form-actions">
        <button className={mode === "delete" ? "btn danger" : "btn primary"} type="submit" disabled={pending}>
          {mode === "delete" ? m.delete : mode === "reset" ? m.roleReset : m.save}
        </button>
        <button className="btn" type="button" onClick={onCancel}>
          {m.cancel}
        </button>
      </div>
    </form>
  );
}

function DiffList({ title, sign, items }: { title: string; sign: "+" | "−"; items: Capability[] }) {
  const locale = useLocale();
  if (items.length === 0) return null;
  return (
    <div className={sign === "+" ? "diff-list added" : "diff-list removed"}>
      <p>{title}</p>
      <ul>
        {items.map((id) => (
          <li key={id}>
            <span aria-hidden="true">{sign}</span> {capabilityLabel(id, locale)}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RoleTable({ roles, baseline }: { roles: RoleDefaults["roles"]; baseline: Capability[] }) {
  const m = useMessages();
  const locale = useLocale();
  const columns = [{ id: "", label: m.roleEveryone, capabilities: baseline }, ...roles.map((role) => ({ ...role, label: role.label[locale] }))];
  return (
    <div className="table-wrap">
      <table className="role-table">
        <thead>
          <tr>
            <th scope="col">{m.permission}</th>
            {columns.map((column) => (
              <th key={column.id} scope="col">
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        {CAPABILITY_GROUPS.map((area) => (
          <tbody key={area.id}>
            <tr className="area-row">
              <th colSpan={columns.length + 1} scope="rowgroup">
                <AreaName area={area} />
              </th>
            </tr>
            {area.items.map((item) => (
              <tr key={item.id}>
                <th scope="row">{item.label[locale]}</th>
                {columns.map((column) =>
                  column.capabilities.includes(item.id) ? (
                    <td key={column.id} data-label={column.label}>
                      <Icon name="check" />
                      <span className="sr-only">{m.roleHeld}</span>
                    </td>
                  ) : (
                    <td key={column.id} className="off" />
                  ),
                )}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

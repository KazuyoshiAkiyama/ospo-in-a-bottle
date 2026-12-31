"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useLocale, useMessages } from "@/components/locale";
import { SendResult, useSend } from "@/components/use-send";
import { UserPermissionDetails } from "@/components/user-permissions";
import type { RoleOption } from "@/src/server/roles";
import type { Capability } from "@/src/shared/capabilities";

export type AccountPerson = {
  id: string;
  email: string;
  name: string;
  department: string;
  managerId: string | null;
  managerName: string;
  roles: string[];
  active: boolean;
  linked: boolean;
};

export function AccountBoard({
  people,
  roleOptions,
  currentUserId,
  own,
}: {
  people: AccountPerson[];
  roleOptions: RoleOption[];
  currentUserId: string;
  own: Capability[];
}) {
  const m = useMessages();
  const { send, result } = useSend();
  const managers = people.filter((person) => person.active);
  const manages = own.includes("users.manage");

  return (
    <section className="card" style={{ marginTop: 16 }}>
      <h2>{m.accountsTitle}</h2>
      <p className="muted">{m.accountsHelp}</p>
      <SendResult result={result} />
      {manages && own.includes("users.roles.assign") ? (
        <CreateUser
          managers={managers}
          roleOptions={roleOptions}
          own={own}
          onCreate={(body) => send("/api/users", "POST", body, m.userCreated)}
        />
      ) : null}
      <div className="table-wrap" style={{ marginTop: 16 }}>
        <table>
          <thead>
            <tr>
              <th>{m.name}</th>
              <th>{m.email}</th>
              <th>{m.department}</th>
              <th>{m.managerField}</th>
              <th>{m.roles}</th>
              <th>{m.status}</th>
              <th>{m.editUser}</th>
            </tr>
          </thead>
          <tbody>
            {people.map((person) => (
              <AccountRow
                key={`${person.id}:${person.roles.join(",")}:${person.active}:${person.linked}`}
                person={person}
                managers={managers}
                roleOptions={roleOptions}
                own={own}
                self={person.id === currentUserId}
                onSave={(body) =>
                  manages
                    ? send(`/api/users/${person.id}`, "PATCH", body, m.userSaved)
                    : send(`/api/users/${person.id}/roles`, "PUT", { roles: body.roles }, m.userSaved)
                }
              />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function CreateUser({
  managers,
  roleOptions,
  own,
  onCreate,
}: {
  managers: AccountPerson[];
  roleOptions: RoleOption[];
  own: Capability[];
  onCreate: (body: Record<string, unknown>) => Promise<unknown>;
}) {
  const m = useMessages();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [department, setDepartment] = useState("");
  const [managerId, setManagerId] = useState("");
  const [password, setPassword] = useState("");
  const [roles, setRoles] = useState(roleOptions.slice(0, 1).map((role) => role.id));
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        void onCreate({ name, email, department, managerId: managerId || null, roles, password });
      }}
    >
      <h3>{m.addUser}</h3>
      <div className="field">
        <label htmlFor="newName">{m.name}</label>
        <input id="newName" value={name} onChange={(event) => setName(event.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="newEmail">{m.email}</label>
        <input id="newEmail" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="newDepartment">{m.department}</label>
        <input id="newDepartment" value={department} onChange={(event) => setDepartment(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="newManager">{m.managerField}</label>
        <select id="newManager" value={managerId} onChange={(event) => setManagerId(event.target.value)}>
          <option value="">{m.noManager}</option>
          {managers.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="newPassword">{m.initialPassword}</label>
        <input id="newPassword" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} />
      </div>
      <RoleChecks options={roleOptions} roles={roles} own={own} onChange={setRoles} />
      <button className="btn primary" type="submit">
        {m.addUser}
      </button>
    </form>
  );
}

function AccountRow({
  person,
  managers,
  roleOptions,
  own,
  self,
  onSave,
}: {
  person: AccountPerson;
  managers: AccountPerson[];
  roleOptions: RoleOption[];
  own: Capability[];
  self: boolean;
  onSave: (body: Record<string, unknown>) => Promise<unknown>;
}) {
  const m = useMessages();
  const locale = useLocale();
  const manages = own.includes("users.manage");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(person.name);
  const [department, setDepartment] = useState(person.department);
  const [managerId, setManagerId] = useState(person.managerId ?? "");
  const [roles, setRoles] = useState(person.roles);
  const [active, setActive] = useState(person.active);
  const [unlinkSignIn, setUnlinkSignIn] = useState(false);
  const [password, setPassword] = useState("");
  return (
    <>
      <tr>
        <td data-label={m.name}>{person.name}</td>
        <td data-label={m.email}>{person.email}</td>
        <td data-label={m.department}>{person.department || m.dash}</td>
        <td data-label={m.managerField}>{person.managerName || m.dash}</td>
        <td data-label={m.roles}>{roleOptions.filter((role) => person.roles.includes(role.id)).map((role) => role.label[locale]).join(" / ")}</td>
        <td data-label={m.status}>{person.active ? m.userActive : m.userInactive}</td>
        <td data-label={m.editUser}>
          <button className="btn" type="button" aria-expanded={open} aria-label={`${m.editUser}: ${person.name}`} onClick={() => setOpen((value) => !value)}>
            {m.editUser}
          </button>
        </td>
      </tr>
      {open ? (
        <tr>
          <td className="wide" colSpan={7}>
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault();
                void onSave({
                  name,
                  department,
                  managerId: managerId || null,
                  roles,
                  active,
                  password: password || undefined,
                  unlinkSignIn,
                });
              }}
            >
              {manages ? (
                <>
                  <div className="field">
                    <label htmlFor={`name-${person.id}`}>{m.name}</label>
                    <input id={`name-${person.id}`} value={name} onChange={(event) => setName(event.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor={`department-${person.id}`}>{m.department}</label>
                    <input id={`department-${person.id}`} value={department} onChange={(event) => setDepartment(event.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor={`manager-${person.id}`}>{m.managerField}</label>
                    <select id={`manager-${person.id}`} value={managerId} onChange={(event) => setManagerId(event.target.value)}>
                      <option value="">{m.noManager}</option>
                      {managers
                        .filter((item) => item.id !== person.id)
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </>
              ) : null}
              <RoleChecks
                options={roleOptions}
                roles={roles}
                own={own}
                held={person.roles}
                self={self}
                onChange={setRoles}
              />
              {self ? <p className="muted">{m.selfAdminLock}</p> : null}
              {manages ? (
                <>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={active}
                      disabled={self}
                      onChange={(event) => setActive(event.target.checked)}
                    />
                    {m.userActive}
                  </label>
                  {self ? <p className="muted">{m.selfActiveLock}</p> : null}
                  {person.linked ? (
                    <div>
                      <label className="check">
                        <input type="checkbox" checked={unlinkSignIn} onChange={(event) => setUnlinkSignIn(event.target.checked)} />
                        {m.unlinkSignIn}
                      </label>
                      <p className="muted">{m.unlinkSignInHelp}</p>
                    </div>
                  ) : null}
                  <div className="field">
                    <label htmlFor={`password-${person.id}`}>{m.resetPassword}</label>
                    <input
                      id={`password-${person.id}`}
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      minLength={8}
                    />
                  </div>
                </>
              ) : null}
              <button className="btn primary" type="submit">
                {m.save}
              </button>
            </form>
            <UserPermissionDetails userId={person.id} own={own} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

function RoleChecks({
  options,
  roles,
  own,
  held = [],
  self = false,
  onChange,
}: {
  options: RoleOption[];
  roles: string[];
  own: Capability[];
  held?: string[];
  self?: boolean;
  onChange: (roles: string[]) => void;
}) {
  const m = useMessages();
  const locale = useLocale();
  const locked = (role: RoleOption) => {
    if (!own.includes("users.roles.assign")) return true;
    if (held.includes(role.id)) return self && role.administration;
    return role.capabilities.some((id) => !own.includes(id));
  };
  return (
    <fieldset className="checks">
      <legend>{m.roles}</legend>
      {options.map((role) => (
        <label key={role.id} className="check">
          <input
            type="checkbox"
            checked={roles.includes(role.id)}
            disabled={locked(role)}
            onChange={() => onChange(roles.includes(role.id) ? roles.filter((item) => item !== role.id) : [...roles, role.id])}
          />
          {role.label[locale]}
        </label>
      ))}
    </fieldset>
  );
}

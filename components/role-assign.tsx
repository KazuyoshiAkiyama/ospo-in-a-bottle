"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useMessages } from "@/components/locale";
import { roleLabel, translateError } from "@/src/shared/messages";
import type { Role } from "@/src/server/types";

const ROLES: Role[] = ["developer", "manager", "ospo", "legal", "admin"];

export function RoleAssign({ people }: { people: { id: string; name: string; roles: Role[] }[] }) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [pending, setPending] = useState("");
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);

  async function save(id: string, roles: Role[]) {
    setPending(id);
    setMessage("");
    setSaved(false);
    const response = await fetch(`/api/users/${id}/roles`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ roles }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    setPending("");
    if (!response.ok) {
      setMessage(translateError(body.error ?? m.saveFailed, locale));
      return;
    }
    setSaved(true);
    setMessage(m.rolesSaved);
    router.refresh();
  }

  return (
    <section className="card" style={{ marginTop: 16 }}>
      <h2>{m.roles}</h2>
      <p className="muted">{m.rolesHelp}</p>
      {message ? <p className={saved ? "muted" : "error"}>{message}</p> : null}
      {people.map((person) => (
        <RoleRow key={`${person.id}:${person.roles.join(",")}`} person={person} pending={pending === person.id} onSave={save} />
      ))}
    </section>
  );
}

function RoleRow({
  person,
  pending,
  onSave,
}: {
  person: { id: string; name: string; roles: Role[] };
  pending: boolean;
  onSave: (id: string, roles: Role[]) => void;
}) {
  const m = useMessages();
  const locale = useLocale();
  const [roles, setRoles] = useState(person.roles);
  function toggle(role: Role) {
    setRoles((current) => (current.includes(role) ? current.filter((item) => item !== role) : [...current, role]));
  }
  return (
    <form
      className="role-row"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(person.id, roles);
      }}
    >
      <strong>{person.name}</strong>
      <div className="checks">
        {ROLES.map((role) => (
          <label key={role} className="check">
            <input type="checkbox" checked={roles.includes(role)} onChange={() => toggle(role)} />
            {roleLabel(role, locale)}
          </label>
        ))}
      </div>
      <button className="btn" type="submit" disabled={pending}>
        {m.save}
      </button>
    </form>
  );
}

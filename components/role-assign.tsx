"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ROLE_LABEL } from "@/src/shared/labels";
import type { Role } from "@/src/server/types";

const ROLES: Role[] = ["developer", "manager", "ospo", "legal", "admin"];

export function RoleAssign({ people }: { people: { id: string; name: string; roles: Role[] }[] }) {
  const router = useRouter();
  const [pending, setPending] = useState("");
  const [message, setMessage] = useState("");

  async function save(id: string, roles: Role[]) {
    setPending(id);
    setMessage("");
    const response = await fetch(`/api/users/${id}/roles`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ roles }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    setPending("");
    if (!response.ok) {
      setMessage(body.error ?? "保存できませんでした");
      return;
    }
    setMessage("ロールを保存しました");
    router.refresh();
  }

  return (
    <section className="card" style={{ marginTop: 16 }}>
      <h2>ロール</h2>
      <p className="muted">一人が複数のロールを持てます。デモモードを切ると、自分の申請は自分では承認できません。</p>
      {message ? <p className={message.includes("保存しました") ? "muted" : "error"}>{message}</p> : null}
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
            {ROLE_LABEL[role]}
          </label>
        ))}
      </div>
      <button className="btn" type="submit" disabled={pending}>
        保存
      </button>
    </form>
  );
}

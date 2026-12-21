"use client";

import { useMessages, roleLabelClient } from "@/components/locale";

export function RoleSwitch({ people, currentId }: { people: { id: string; role: string }[]; currentId: string }) {
  const m = useMessages();
  async function act(userId: string) {
    if (userId === currentId) return;
    const response = await fetch("/api/auth/act-as", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    if (response.ok) window.location.href = "/";
  }

  return (
    <div className="roles" role="group" aria-label={m.roleAdmin}>
      {people.map((person) => (
        <button key={person.id} type="button" aria-pressed={person.id === currentId} onClick={() => act(person.id)}>
          {roleLabelClient(person.role, m)}
        </button>
      ))}
    </div>
  );
}

"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useMessages } from "@/components/locale";

export function RoleSwitch({ people, currentId }: { people: { id: string; name: string; roleLabel: string }[]; currentId: string }) {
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
    <label className="role-select">
      <span className="sr-only">{m.roleSelect}</span>
      <select aria-label={m.roleSelect} value={currentId} onChange={(event) => void act(event.target.value)}>
        {people.map((person) => (
          <option key={person.id} value={person.id}>
            {person.name} ({person.roleLabel})
          </option>
        ))}
      </select>
    </label>
  );
}

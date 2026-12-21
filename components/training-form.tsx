"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useMessages } from "@/components/locale";
import { translateError } from "@/src/shared/messages";

export function TrainingForm({
  users,
  courseId,
}: {
  users: { id: string; name: string }[];
  courseId: string;
}) {
  const router = useRouter();
  const m = useMessages();
  const locale = useLocale();
  const [selected, setSelected] = useState<string[]>([]);
  const [completedOn, setCompletedOn] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(false);
  const [pending, setPending] = useState(false);

  function toggle(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    setOk(false);
    const response = await fetch("/api/training", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userIds: selected, courseId, completedOn, note }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    setPending(false);
    if (!response.ok) {
      setMessage(translateError(body.error ?? m.registerFailed, locale));
      return;
    }
    setSelected([]);
    setNote("");
    setOk(true);
    setMessage(m.recorded);
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>{m.recordTraining}</h2>
      <p className="muted">{m.trainingFormHelp}</p>
      <fieldset className="stack">
        <legend>{m.person}</legend>
        {users.map((user) => (
          <label className="check" key={user.id}>
            <input type="checkbox" checked={selected.includes(user.id)} onChange={() => toggle(user.id)} />
            {user.name}
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor="completedOn">{m.completedOn}</label>
        <input id="completedOn" type="date" value={completedOn} onChange={(event) => setCompletedOn(event.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="trainingNote">{m.memo}</label>
        <input id="trainingNote" value={note} onChange={(event) => setNote(event.target.value)} />
      </div>
      {message ? <p className={ok ? "muted" : "error"}>{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        {m.recordAction}
      </button>
    </form>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function TrainingForm({
  users,
  courseId,
}: {
  users: { id: string; name: string }[];
  courseId: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [completedOn, setCompletedOn] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  function toggle(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const response = await fetch("/api/training", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userIds: selected, courseId, completedOn, note }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    setPending(false);
    if (!response.ok) {
      setMessage(body.error ?? "登録できませんでした");
      return;
    }
    setSelected([]);
    setNote("");
    setMessage("登録しました");
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2>受講記録を登録</h2>
      <p className="muted">複数人を選んで、同じ受講日でまとめて登録できます。自己申告は使いません。</p>
      <fieldset className="stack">
        <legend>利用者</legend>
        {users.map((user) => (
          <label className="check" key={user.id}>
            <input type="checkbox" checked={selected.includes(user.id)} onChange={() => toggle(user.id)} />
            {user.name}
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor="completedOn">受講日</label>
        <input id="completedOn" type="date" value={completedOn} onChange={(event) => setCompletedOn(event.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="trainingNote">メモ</label>
        <input id="trainingNote" value={note} onChange={(event) => setNote(event.target.value)} />
      </div>
      {message ? <p className={message === "登録しました" ? "muted" : "error"}>{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        登録する
      </button>
    </form>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Settings = {
  retentionYears: number;
  fiscalYearStartMonth: number;
  requireManagerApproval: boolean;
  requireLegalForPublication: boolean;
  contributionSimpleRoute: boolean;
};

export function SettingsForm({ initial }: { initial: Settings }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const response = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(value),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    setPending(false);
    if (!response.ok) {
      setMessage(body.error ?? "保存できませんでした");
      return;
    }
    setMessage("保存しました。新しい申請から反映されます。");
    router.refresh();
  }

  return (
    <form className="card stack" onSubmit={save}>
      <div className="field">
        <label htmlFor="retentionYears">保持年数</label>
        <input
          id="retentionYears"
          type="number"
          min={1}
          max={30}
          value={value.retentionYears}
          onChange={(event) => setValue({ ...value, retentionYears: Number(event.target.value) })}
        />
      </div>
      <div className="field">
        <label htmlFor="startMonth">年度の開始月</label>
        <select
          id="startMonth"
          value={value.fiscalYearStartMonth}
          onChange={(event) => setValue({ ...value, fiscalYearStartMonth: Number(event.target.value) })}
        >
          {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
            <option key={month} value={month}>
              {month}月
            </option>
          ))}
        </select>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={value.requireManagerApproval}
          onChange={(event) => setValue({ ...value, requireManagerApproval: event.target.checked })}
        />
        すべての申請で上長承認を必須にする
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.requireLegalForPublication}
          onChange={(event) => setValue({ ...value, requireLegalForPublication: event.target.checked })}
        />
        公開申請は法務審査を必須にする
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.contributionSimpleRoute}
          onChange={(event) => setValue({ ...value, contributionSimpleRoute: event.target.checked })}
        />
        貢献申請は OSPO の承認で完了する
      </label>
      {message ? <p className={message.startsWith("保存しました") ? "muted" : "error"}>{message}</p> : null}
      <button className="btn primary" type="submit" disabled={pending}>
        保存する
      </button>
    </form>
  );
}

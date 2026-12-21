"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { fiscalYearLabel } from "@/src/shared/format";

type ArchiveItem = {
  id: string;
  purposeLabel: string;
  fiscalYear: number | null;
  sha256: string;
  target: string;
  key: string;
};

export function ArchiveForm({
  years,
  current,
  archives,
  localArchive,
}: {
  years: number[];
  current: number;
  archives: ArchiveItem[];
  localArchive: boolean;
}) {
  const router = useRouter();
  const [year, setYear] = useState(years.includes(current) ? current : years[0]);
  const [items, setItems] = useState(archives);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const response = await fetch("/api/archives", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fiscalYear: year }),
    });
    const body = (await response.json().catch(() => ({}))) as ArchiveItem & { error?: string };
    setPending(false);
    if (!response.ok || !body.id) {
      setMessage(body.error ?? "保存できませんでした");
      return;
    }
    setItems((currentItems) => [body, ...currentItems.filter((item) => item.id !== body.id)]);
    setMessage(`${fiscalYearLabel(year)}の写しを保存しました。${body.sha256.slice(0, 12)}`);
    router.refresh();
  }

  return (
    <>
      <form className="stack" onSubmit={save}>
        <div className="field">
          <label htmlFor="archiveYear">年度</label>
          <select id="archiveYear" value={year} onChange={(event) => setYear(Number(event.target.value))}>
            {years.map((item) => (
              <option key={item} value={item}>
                {fiscalYearLabel(item)}
              </option>
            ))}
          </select>
        </div>
        {message ? <p className={message.includes("保存しました") ? "muted" : "error"}>{message}</p> : null}
        <button className="btn primary" type="submit" disabled={pending}>
          この年度の写しを作る
        </button>
      </form>
      {items.length === 0 ? <p className="muted">まだ写しはありません。</p> : null}
      {items.length > 0 ? (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              {item.purposeLabel}
              {item.fiscalYear ? ` ${fiscalYearLabel(item.fiscalYear)}` : ""} {item.sha256.slice(0, 12)}
              {localArchive && item.target === "local-dir" ? (
                <>
                  {" "}
                  <a href={`/api/archives/${item.id}`}>ダウンロード</a>
                </>
              ) : (
                <span className="muted"> {item.key}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

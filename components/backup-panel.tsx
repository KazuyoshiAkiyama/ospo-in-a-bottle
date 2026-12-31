// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { DatabaseCopy, ReplicaDestination } from "@/src/server/backup";
import type { Locale } from "@/src/shared/locale";
import type { Messages } from "@/src/shared/messages";

export function BackupPanel({ destination, copies, m, locale }: { destination: ReplicaDestination; copies: DatabaseCopy[]; m: Messages; locale: Locale }) {
  const safe = destination === "s3" || destination === "directory";
  const text = { s3: m.backup_s3, directory: m.backup_directory, "same-disk": m.backup_sameDisk, unknown: m.backup_unknown };
  const time = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tokyo" });
  return (
    <section className="card" style={{ marginTop: 16 }}>
      <h2>{m.backupTitle}</h2>
      <p className={safe ? undefined : "error"}>{text[destination]}</p>
      <h3>{m.backupCopies}</h3>
      <p className="muted">{m.backupCopiesHelp}</p>
      {copies.length === 0 ? <p className="muted">{m.backupCopiesEmpty}</p> : null}
      <ul>
        {copies.map((copy) => (
          <li key={copy.name}>
            <code>{copy.name}</code> <span className="muted">{time.format(new Date(copy.createdAt))}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

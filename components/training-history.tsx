// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Locale } from "@/src/shared/locale";
import { messages } from "@/src/shared/messages";
import type { RecordSource } from "@/src/shared/training";
import { trainingMessages } from "@/src/shared/training-messages";

export function TrainingHistory({
  locale,
  records,
  titles,
}: {
  locale: Locale;
  records: { id: string; courseId: string; completedOn: string; expiresOn: string; source: RecordSource; revoked: boolean }[];
  titles: Record<string, string>;
}) {
  const m = messages(locale);
  const t = trainingMessages(locale);
  return (
    <>
      <h2 style={{ marginTop: 24 }}>{m.trainingHistory}</h2>
      {records.length === 0 ? <p className="muted">{m.emptyTraining}</p> : null}
      {records.length > 0 ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t.course}</th>
                <th>{m.completedOn}</th>
                <th>{m.due}</th>
                <th>{t.sourceLabel}</th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => (
                <tr key={record.id}>
                  <td data-label={t.course}>{titles[record.courseId] ?? record.courseId}</td>
                  <td data-label={m.completedOn}>{record.completedOn}</td>
                  <td data-label={m.due}>{record.revoked ? t.revoked : record.expiresOn}</td>
                  <td data-label={t.sourceLabel}>{t.source[record.source]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { ExternalLink } from "@/components/external-link";
import type { Locale } from "@/src/shared/locale";
import { messages } from "@/src/shared/messages";

export function OwnTraining({
  locale,
  courseId,
  guideUrl,
  status,
  expiresOn,
  records,
}: {
  locale: Locale;
  courseId: string;
  guideUrl: string;
  status: string;
  expiresOn: string | null;
  records: { id: string; courseId: string; completedOn: string; expiresOn: string }[];
}) {
  const m = messages(locale);
  return (
    <>
      <section className="card" style={{ marginTop: 16 }}>
        <h2>{m.trainingAvailable}</h2>
        <dl className="facts">
          <dt>{m.course}</dt>
          <dd>{courseId}</dd>
          <dt>{m.trainingStatus}</dt>
          <dd>{status}</dd>
          <dt>{m.due}</dt>
          <dd>{expiresOn ?? m.dash}</dd>
          <dt>{m.guide}</dt>
          <dd>{guideUrl ? <ExternalLink href={guideUrl}>{guideUrl}</ExternalLink> : m.dash}</dd>
        </dl>
      </section>
      <h2 style={{ marginTop: 16 }}>{m.trainingHistory}</h2>
      {records.length === 0 ? <p className="muted">{m.emptyTraining}</p> : null}
      {records.length > 0 ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{m.course}</th>
                <th>{m.completedOn}</th>
                <th>{m.due}</th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => (
                <tr key={record.id}>
                  <td data-label={m.course}>{record.courseId}</td>
                  <td data-label={m.completedOn}>{record.completedOn}</td>
                  <td data-label={m.due}>{record.expiresOn}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

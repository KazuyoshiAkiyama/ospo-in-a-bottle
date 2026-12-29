// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { ImportPanel } from "@/components/import-panel";
import { canViewAmounts, canWriteAmounts, listImports } from "@/src/server/amounts";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { formatDateTime } from "@/src/shared/format";
import { messages } from "@/src/shared/messages";

export default async function ImportPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const m = messages(locale);
  if (!canViewAmounts(actor)) {
    return (
      <>
        <h1>{m.csvImport}</h1>
        <p>{m.amountsDenied}</p>
      </>
    );
  }
  const imports = await listImports(actor);
  return (
    <>
      <p className="eyebrow">
        <Link href="/amounts">{m.amounts}</Link>
      </p>
      <h1>{m.csvImport}</h1>
      <div className="grid-2" style={{ marginTop: 16 }}>
        {canWriteAmounts(actor) ? <ImportPanel /> : null}
        <section className="card">
          <h2>{m.recentImports}</h2>
          {imports.length === 0 ? <p className="muted">{m.empty}</p> : null}
          <ul className="history">
            {imports.map((item) => (
              <li key={item.id}>
                <time dateTime={item.importedAt}>{formatDateTime(item.importedAt)}</time>
                <div>
                  <strong>{item.filename}</strong> {m.rows(item.rowCount)}
                  <span className="muted"> {item.status === "replaced" ? m.replaced : item.mode === "replace" ? m.replace : m.add}</span>
                  {item.confirmReason ? <p style={{ margin: "4px 0 0" }}>{item.confirmReason}</p> : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
  });
}

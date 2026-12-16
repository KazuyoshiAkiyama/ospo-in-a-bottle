import Link from "next/link";
import { ImportPanel } from "@/components/import-panel";
import { canWriteAmounts, listImports } from "@/src/server/amounts";
import { requireActor } from "@/src/server/page-actor";
import { formatDateTime } from "@/src/shared/format";

export default async function ImportPage() {
  const actor = await requireActor();
  if (!canWriteAmounts(actor)) {
    return (
      <>
        <h1>CSV取込</h1>
        <p>金額の取り込みは OSPO が行います。</p>
        <Link href="/amounts">金額一覧へ</Link>
      </>
    );
  }
  const imports = await listImports();
  return (
    <>
      <p className="eyebrow">
        <Link href="/amounts">金額</Link>
      </p>
      <h1>CSV取込</h1>
      <div className="grid-2" style={{ marginTop: 16 }}>
        <ImportPanel />
        <section className="card">
          <h2>最近の取込</h2>
          {imports.length === 0 ? <p className="muted">まだありません。</p> : null}
          <ul className="history">
            {imports.map((item) => (
              <li key={item.id}>
                <time dateTime={item.importedAt}>{formatDateTime(item.importedAt)}</time>
                <div>
                  <strong>{item.filename}</strong> {item.rowCount}件
                  <span className="muted"> · {item.status === "replaced" ? "置換済み" : item.mode === "replace" ? "置換" : "追加"}</span>
                  {item.confirmReason ? <p style={{ margin: "4px 0 0" }}>{item.confirmReason}</p> : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

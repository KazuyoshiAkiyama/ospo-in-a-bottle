import Link from "next/link";
import { NoteForm, NoteStaffButtons } from "@/components/prereview-forms";
import { requireActor } from "@/src/server/page-actor";
import { listNotes, listProjects } from "@/src/server/prereview";
import { getSettings } from "@/src/server/settings";
import { hasRole } from "@/src/server/workflow";

export default async function ContributionNotesPage() {
  const actor = await requireActor();
  const settings = await getSettings();
  const notes = await listNotes(actor);
  const ospo = hasRole(actor, "ospo") || hasRole(actor, "admin");
  const canWrite = hasRole(actor, "developer") || hasRole(actor, "admin");
  const projects = (await listProjects(actor)).filter((project) => project.effectiveStatus === "approved" || project.effectiveStatus === "rereview");
  return (
    <>
      <h1>貢献の届け出</h1>
      <p className="lede">事前承認のプロジェクトと有効な資格があるとき、範囲内の貢献は申請を通さずに届け出ます。</p>
      {!settings.prereview.fastRouteEnabled ? (
        <p className="banner" style={{ marginTop: 16 }}>
          届け出は使えません。
          <Link href="/applications/new?type=contribution">貢献申請</Link>
          を作成してください。
        </p>
      ) : null}
      {settings.prereview.fastRouteEnabled && canWrite ? (
        <div style={{ marginTop: 16 }}>
          <NoteForm projects={projects.map((project) => ({ id: project.id, name: project.name, tierLabel: project.tierLabel }))} />
        </div>
      ) : null}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>一覧</h2>
        {notes.length === 0 ? <p className="muted">まだ届け出がありません。</p> : null}
        {notes.map((note) => (
          <article key={note.id} className="stack" style={{ marginTop: 12 }}>
            <p>
              <strong>{note.projectName}</strong>
              <span className="muted"> {note.statusLabel}</span>
              {note.spotCheckTarget ? <span className="muted"> 抜き取り対象</span> : null}
            </p>
            <p>{note.content}</p>
            {note.fallbackReason ? <p className="muted">{note.fallbackReason}</p> : null}
            {note.fallbackApplicationId ? (
              <p>
                <Link href={`/applications/${note.fallbackApplicationId}`}>通常の貢献申請を開く</Link>
              </p>
            ) : null}
            {ospo ? <NoteStaffButtons noteId={note.id} lockVersion={note.lockVersion} status={note.status} /> : null}
          </article>
        ))}
      </section>
    </>
  );
}

import Link from "next/link";
import { NoteForm, NoteStaffButtons } from "@/components/prereview-forms";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { listNotes, listProjects } from "@/src/server/prereview";
import { getSettings } from "@/src/server/settings";
import { hasRole } from "@/src/server/workflow";
import { messages, noteStatusLabel } from "@/src/shared/messages";

export default async function ContributionNotesPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const m = messages(locale);
  const settings = await getSettings();
  const notes = await listNotes(actor);
  const ospo = hasRole(actor, "ospo") || hasRole(actor, "admin");
  const canWrite = hasRole(actor, "developer") || hasRole(actor, "admin");
  const projects = (await listProjects(actor)).filter((project) => project.effectiveStatus === "approved" || project.effectiveStatus === "rereview");
  return (
    <>
      <h1>{m.notesTitle}</h1>
      <p className="lede">{m.notesLede}</p>
      {!settings.prereview.fastRouteEnabled ? (
        <p className="banner" style={{ marginTop: 16 }}>
          {m.notesDisabled} <Link href="/applications/new?type=contribution">{m.createContribution}</Link>
        </p>
      ) : null}
      {settings.prereview.fastRouteEnabled && canWrite ? (
        <div style={{ marginTop: 16 }}>
          <NoteForm projects={projects.map((project) => ({ id: project.id, name: project.name, tier: project.tier }))} />
        </div>
      ) : null}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>{m.list}</h2>
        {notes.length === 0 ? <p className="muted">{m.emptyNotes}</p> : null}
        {notes.map((note) => (
          <article key={note.id} className="stack" style={{ marginTop: 12 }}>
            <p>
              <strong>{note.projectName}</strong>
              <span className="muted"> {noteStatusLabel(note.status, locale)}</span>
              {note.spotCheckTarget ? <span className="muted"> {m.spotCheck}</span> : null}
            </p>
            <p>{note.content}</p>
            {note.fallbackReason ? <p className="muted">{note.fallbackReason}</p> : null}
            {note.fallbackApplicationId ? (
              <p>
                <Link href={`/applications/${note.fallbackApplicationId}`}>{m.openContribution}</Link>
              </p>
            ) : null}
            {ospo ? <NoteStaffButtons noteId={note.id} lockVersion={note.lockVersion} status={note.status} /> : null}
          </article>
        ))}
      </section>
    </>
  );
  });
}

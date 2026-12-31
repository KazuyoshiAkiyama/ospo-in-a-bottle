// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { ExternalLink } from "@/components/external-link";
import { NoteStaffButtons } from "@/components/prereview-forms";
import { can } from "@/src/server/authorize";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { listNotes } from "@/src/server/prereview";
import { messages, noteStatusLabel } from "@/src/shared/messages";
import { noticeText } from "@/src/shared/notice";

export default async function ContributionNotesPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const m = messages(locale);
  const t = noticeText(locale);
  const notes = await listNotes(actor);
  return (
    <>
      <p className="eyebrow">
        <Link href="/applications">{m.applications}</Link>
      </p>
      <h1>{t.earlierTitle}</h1>
      <p className="muted">{t.earlierBody}</p>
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
            {note.changeUrl ? <p><ExternalLink href={note.changeUrl}>{note.changeUrl}</ExternalLink></p> : null}
            <p>{note.content}</p>
            {note.fallbackReason ? <p className="muted">{note.fallbackReason}</p> : null}
            {note.fallbackApplicationId ? (
              <p>
                <Link href={`/applications/${note.fallbackApplicationId}`}>{m.openContribution}</Link>
              </p>
            ) : null}
            {can(actor, "note.manage") ? <NoteStaffButtons noteId={note.id} lockVersion={note.lockVersion} status={note.status} canConvert={can(actor, "application.create.on_behalf")} /> : null}
          </article>
        ))}
      </section>
    </>
  );
  });
}

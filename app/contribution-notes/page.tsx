// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { Callout } from "@/components/callout";
import { ExternalLink } from "@/components/external-link";
import { Icon } from "@/components/icons";
import { InfoTip } from "@/components/info-tip";
import { NoteForm, NoteStaffButtons } from "@/components/prereview-forms";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { getQualification, listNotes, listProjects } from "@/src/server/prereview";
import { trainingFor } from "@/src/server/qualification-profile";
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
  const projects = (await listProjects(actor)).filter(
    (project) => project.tier === "preapproved" && project.effectiveStatus === "approved",
  );
  const qualification = await getQualification(actor.id);
  const training = (await trainingFor([actor.id])).get(actor.id);
  const checks = [
    { ok: projects.length > 0, label: m.eligibleProject, icon: "check" as const },
    { ok: qualification?.effectiveStatus === "qualified", label: m.eligibleQualification, icon: "badge" as const },
    { ok: training?.state === "satisfied", label: m.eligibleTraining, icon: "training" as const },
  ];
  return (
    <>
      <div className="heading-row">
        <h1>{m.notesTitle}</h1>
        <InfoTip text={m.tipNotice} />
      </div>
      <section className="card" style={{ marginTop: 16 }}>
        <div className="heading-row">
          <h2>{m.eligibility}</h2>
          <InfoTip text={m.tipFastRoute} />
        </div>
        {checks.map((item) => (
          <p className="account-row" key={item.label}>
            <Icon name={item.ok ? item.icon : "warning"} />
            {item.label}
          </p>
        ))}
      </section>
      {training?.state !== "satisfied" ? <Callout title={`${m.trainingMissing} · ${m.criticalTraining}`}>{m.trainingUnlock}</Callout> : null}
      {!settings.prereview.fastRouteEnabled ? (
        <Callout title={m.notesDisabled}>
          <Link href="/applications/new?type=contribution">{m.createContribution}</Link>
        </Callout>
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
            {note.changeUrl ? <p><ExternalLink href={note.changeUrl}>{note.changeUrl}</ExternalLink></p> : null}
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

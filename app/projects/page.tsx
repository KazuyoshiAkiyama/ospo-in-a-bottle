// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { InfoTip } from "@/components/info-tip";
import { ProjectForm } from "@/components/prereview-forms";
import { can } from "@/src/server/authorize";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { listProjects } from "@/src/server/prereview";
import { messages, projectStatusLabel, tierLabel, warningText } from "@/src/shared/messages";

export default async function ProjectsPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const m = messages(locale);
  const projects = await listProjects(actor);
  const canRegister = can(actor, "project.create");
  return (
    <>
      <div className="heading-row">
        <h1>{m.projects}</h1>
        <InfoTip text={m.projectsLede} />
      </div>
      {canRegister ? (
        <div style={{ marginTop: 16 }}>
          <Link className="btn primary" href="/applications/new?type=project_registration">{m.requestProject}</Link>
        </div>
      ) : null}
      {can(actor, "project.manage") ? (
        <details style={{ marginTop: 16 }}>
          <summary>{m.addProjectDirectly}</summary>
          <ProjectForm />
        </details>
      ) : null}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>{m.list}</h2>
        {projects.length === 0 ? <p className="muted">{m.empty}</p> : null}
        {projects.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{m.name}</th>
                  <th>{m.tier}</th>
                  <th>{m.status}</th>
                  <th>{m.due}</th>
                  <th>{m.warnings}</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((project) => (
                  <tr key={project.id}>
                    <td data-label={m.name}>
                      <Link href={`/projects/${project.id}`}>{project.name}</Link>
                    </td>
                    <td data-label={m.tier}>{tierLabel(project.tier, locale)}</td>
                    <td data-label={m.status}>{projectStatusLabel(project.effectiveStatus, locale)}</td>
                    <td data-label={m.due}>{project.expiresOn ?? m.dash}</td>
                    <td data-label={m.warnings}>
                      {project.warnings.length > 0 ? project.warnings.map((item) => warningText(item.message, locale)).join(" / ") : m.dash}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </>
  );
  });
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { notFound } from "next/navigation";
import { Callout } from "@/components/callout";
import { ExternalLink } from "@/components/external-link";
import { InfoTip } from "@/components/info-tip";
import { InsightRefresh } from "@/components/insight-refresh";
import { ProjectStaffForm, TierForm } from "@/components/prereview-forms";
import { AppError } from "@/src/server/errors";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { getProject } from "@/src/server/prereview";
import { hasRole } from "@/src/server/workflow";
import { messages, projectStatusLabel, tierLabel, warningText } from "@/src/shared/messages";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const locale = await getLocale();
  const m = messages(locale);
  const { id } = await params;
  try {
    const project = await getProject(actor, id);
    const ospo = hasRole(actor, "ospo") || hasRole(actor, "admin");
    return (
      <>
        <p className="eyebrow">
          <Link href="/projects">{m.projects}</Link>
        </p>
        <h1>{project.name}</h1>
        <p className="lede"><ExternalLink href={project.repoUrl}>{project.repoUrl}</ExternalLink></p>
        {project.tier === "prohibited" ? <Callout title={m.prohibited}>{project.prohibitionReason}</Callout> : null}
        <section className="card" style={{ marginTop: 16 }}>
          <dl className="facts">
            <dt>{m.decisionStatus}</dt>
            <dd>{project.tier === "preapproved" ? m.allowed : project.tier === "conditional" ? m.conditional : project.tier === "prohibited" ? m.prohibited : tierLabel(project.tier, locale)}</dd>
            <dt>{m.status}</dt>
            <dd>{projectStatusLabel(project.effectiveStatus, locale)}</dd>
            <dt>{m.nextReview}</dt>
            <dd>{project.expiresOn ?? m.unset}</dd>
            <dt>{m.conditions}</dt>
            <dd>{project.conditions || m.dash}</dd>
            <dt>{m.prohibition}</dt>
            <dd>{project.prohibitionReason || m.dash}</dd>
            <dt>{m.rereview}</dt>
            <dd>{project.rereviewReason || m.dash}</dd>
            <dt className="heading-row">{m.scorecard}<InfoTip text={m.tipScorecard} /></dt>
            <dd>{project.insight?.score ?? m.notFetched}</dd>
            <dt className="heading-row">{m.license}<InfoTip text={m.tipLicense} /></dt>
            <dd>
              {project.insight?.license || m.unset}
              {project.insight?.licenseNote ? ` (${project.insight.licenseNote})` : ""}
            </dd>
            <dt className="heading-row">{m.lastActivity}<InfoTip text={m.tipActivity} /></dt>
            <dd>
              {project.insight?.lastActivityAt ? project.insight.lastActivityAt.slice(0, 10) : m.notFetched}
              {project.insight?.inactivityDays != null ? ` (${m.daysAgo(project.insight.inactivityDays)})` : ""}
            </dd>
            <dt className="heading-row">{m.vulnerabilities}<InfoTip text={m.tipOsv} /></dt>
            <dd>
              {project.insight && project.insight.vulnerabilities.length > 0
                ? project.insight.vulnerabilities.map((item) => `${item.id} ${item.severity || ""} ${item.cvss ?? ""}`).join(", ")
                : m.none}
            </dd>
            <dt>{m.warnings}</dt>
            <dd>{project.warnings.length > 0 ? project.warnings.map((item) => warningText(item.message, locale)).join(" / ") : m.none}</dd>
          </dl>
        </section>
        {ospo ? (
          <section className="card" style={{ marginTop: 16 }}>
            <h2>{m.insight}</h2>
            <InfoTip text={m.insightHelp} />
            <InsightRefresh projectId={project.id} />
          </section>
        ) : null}
        {ospo ? (
          <div className="grid-2" style={{ marginTop: 16 }}>
            <TierForm projectId={project.id} />
            <ProjectStaffForm projectId={project.id} />
          </div>
        ) : null}
      </>
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    console.error(error instanceof Error ? error.message : "project page failed");
    return <p>{m.errorTitle}</p>;
  }
}

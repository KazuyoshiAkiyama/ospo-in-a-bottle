import Link from "next/link";
import { notFound } from "next/navigation";
import { ProjectStaffForm, TierForm } from "@/components/prereview-forms";
import { AppError } from "@/src/server/errors";
import { requireActor } from "@/src/server/page-actor";
import { getProject } from "@/src/server/prereview";
import { hasRole } from "@/src/server/workflow";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { id } = await params;
  try {
    const project = await getProject(actor, id);
    const ospo = hasRole(actor, "ospo") || hasRole(actor, "admin");
    return (
      <>
        <p className="eyebrow">
          <Link href="/projects">プロジェクト</Link>
        </p>
        <h1>{project.name}</h1>
        <p className="lede">{project.repoUrl}</p>
        <section className="card" style={{ marginTop: 16 }}>
          <dl className="facts">
            <dt>ティア</dt>
            <dd>{project.tierLabel}</dd>
            <dt>状態</dt>
            <dd>{project.statusLabel}</dd>
            <dt>期限</dt>
            <dd>{project.expiresOn ?? "未確定"}</dd>
            <dt>条件</dt>
            <dd>{project.conditions || "—"}</dd>
            <dt>禁止の理由</dt>
            <dd>{project.prohibitionReason || "—"}</dd>
            <dt>再審査</dt>
            <dd>{project.rereviewReason || "—"}</dd>
          </dl>
        </section>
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
    throw error;
  }
}

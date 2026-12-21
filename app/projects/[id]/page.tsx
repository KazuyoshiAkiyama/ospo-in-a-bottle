import Link from "next/link";
import { notFound } from "next/navigation";
import { InsightRefresh } from "@/components/insight-refresh";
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
            <dt>Scorecard</dt>
            <dd>{project.insight?.score ?? "未取得"}</dd>
            <dt>ライセンス</dt>
            <dd>
              {project.insight?.license || "未確定"}
              {project.insight?.licenseNote ? `（${project.insight.licenseNote}）` : ""}
            </dd>
            <dt>最終更新</dt>
            <dd>
              {project.insight?.lastActivityAt ? project.insight.lastActivityAt.slice(0, 10) : "未取得"}
              {project.insight?.inactivityDays != null ? `（${project.insight.inactivityDays}日）` : ""}
            </dd>
            <dt>脆弱性</dt>
            <dd>
              {project.insight && project.insight.vulnerabilities.length > 0
                ? project.insight.vulnerabilities.map((item) => `${item.id} ${item.severity || ""} ${item.cvss ?? ""}`).join("、")
                : "なし"}
            </dd>
            <dt>注意</dt>
            <dd>{project.warnings.length > 0 ? project.warnings.map((item) => item.message).join(" / ") : "なし"}</dd>
          </dl>
        </section>
        {ospo ? (
          <section className="card" style={{ marginTop: 16 }}>
            <h2>指標</h2>
            <p className="muted">Scorecard、deps.dev、GitHub、OSV、licensee から読み取ります。再審査にするかは設定ファイルです。</p>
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
    throw error;
  }
}

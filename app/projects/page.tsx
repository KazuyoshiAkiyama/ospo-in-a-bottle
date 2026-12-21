import Link from "next/link";
import { ProjectForm } from "@/components/prereview-forms";
import { requireActor } from "@/src/server/page-actor";
import { listProjects } from "@/src/server/prereview";
import { hasRole } from "@/src/server/workflow";

export default async function ProjectsPage() {
  const actor = await requireActor();
  const projects = await listProjects(actor);
  const ospo = hasRole(actor, "ospo") || hasRole(actor, "admin");
  return (
    <>
      <h1>プロジェクト</h1>
      <p className="lede">貢献先の審査状況です。事前承認なら、条件を満たす貢献は届け出で足ります。</p>
      {ospo ? (
        <div style={{ marginTop: 16 }}>
          <ProjectForm />
        </div>
      ) : null}
      <section className="card" style={{ marginTop: 16 }}>
        <h2>一覧</h2>
        {projects.length === 0 ? <p className="muted">まだ登録がありません。</p> : null}
        {projects.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>名前</th>
                  <th>ティア</th>
                  <th>状態</th>
                  <th>期限</th>
                  <th>注意</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((project) => (
                  <tr key={project.id}>
                    <td>
                      <Link href={`/projects/${project.id}`}>{project.name}</Link>
                    </td>
                    <td>{project.tierLabel}</td>
                    <td>{project.statusLabel}</td>
                    <td>{project.expiresOn ?? "—"}</td>
                    <td>{project.warnings.length > 0 ? project.warnings.map((item) => item.message).join(" / ") : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </>
  );
}

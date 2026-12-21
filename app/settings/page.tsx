import { ArchiveForm } from "@/components/archive-form";
import { RoleAssign } from "@/components/role-assign";
import { SettingsForm } from "@/components/settings-form";
import { listArchives } from "@/src/server/archive";
import { verifyAuditChain } from "@/src/server/audit";
import { loadPluginsFile } from "@/src/server/config";
import { fiscalWindow, yearChoices } from "@/src/server/fiscal";
import { requireActor } from "@/src/server/page-actor";
import { getSettings } from "@/src/server/settings";
import { listActiveUsers, loadRoles } from "@/src/server/users";
import { hasRole } from "@/src/server/workflow";
import { fiscalYearLabel } from "@/src/shared/format";

export default async function SettingsPage() {
  const actor = await requireActor();
  const settings = await getSettings();
  const windowInfo = fiscalWindow(settings);
  const admin = hasRole(actor, "admin");
  const chain = admin ? await verifyAuditChain() : null;
  const archives = admin ? await listArchives() : [];
  const years = yearChoices(settings, "search");
  const localArchive = loadPluginsFile().archive === "local-dir";
  const people = admin
    ? await Promise.all(
        (await listActiveUsers()).map(async (user) => ({
          id: user.id,
          name: user.name,
          roles: await loadRoles(user.id, user.role),
        })),
      )
    : [];
  return (
    <>
      <h1>設定</h1>
      <p className="lede">
        いまは{fiscalYearLabel(windowInfo.current)}です。{fiscalYearLabel(windowInfo.oldestEditable)}以降は更新できます。
        {fiscalYearLabel(windowInfo.newestLocked)}以前は残したまま参照のみです。
      </p>
      <div className="grid-2" style={{ marginTop: 16 }}>
        {admin ? (
          <SettingsForm initial={settings} />
        ) : (
          <section className="card">
            <h2>現在の値</h2>
            <dl className="facts">
              <dt>保持年数</dt>
              <dd>{settings.retentionYears}年</dd>
              <dt>開始月</dt>
              <dd>{settings.fiscalYearStartMonth}月</dd>
              <dt>上長承認</dt>
              <dd>{settings.requireManagerApproval ? "すべての申請で必須" : "省略できる"}</dd>
              <dt>公開申請の法務</dt>
              <dd>{settings.requireLegalForPublication ? "必須" : "省略できる"}</dd>
              <dt>貢献申請</dt>
              <dd>{settings.contributionSimpleRoute ? "OSPOの承認で完了" : "法務審査あり"}</dd>
              <dt>デモモード</dt>
              <dd>{settings.demoMode ? "オン" : "オフ"}</dd>
            </dl>
          </section>
        )}
        <section className="card">
          <h2>定義ファイル</h2>
          <p>画面を変える前の初期値と、経路・フォームはファイルです。コードの変更は要りません。</p>
          <ul>
            <li>config/settings.yaml</li>
            <li>config/workflows/</li>
            <li>config/forms/</li>
            <li>config/import-profiles/default.yaml</li>
            <li>config/templates/</li>
            <li>config/plugins.yaml</li>
            <li>config/project-insight.yaml</li>
            <li>config/project-review.yaml</li>
            <li>config/auth.yaml</li>
          </ul>
          {chain ? <p>{chain.ok ? `監査ログは連続しています（${chain.count}件）` : "監査ログの連鎖が壊れています"}</p> : null}
        </section>
      </div>
      {admin ? (
        <section className="card" style={{ marginTop: 16 }}>
          <h2>年度アーカイブ</h2>
          <p>その年度の申請を Excel、Word、CSV、JSON の写しにまとめます。ポータルの記録は削除せず、古い年度は参照のみのままです。</p>
          <ArchiveForm years={years} current={windowInfo.current} archives={archives} localArchive={localArchive} />
        </section>
      ) : null}
      {admin ? <RoleAssign people={people} /> : null}
    </>
  );
}

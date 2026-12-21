import { ArchiveForm } from "@/components/archive-form";
import { RoleAssign } from "@/components/role-assign";
import { SettingsForm } from "@/components/settings-form";
import { listArchives } from "@/src/server/archive";
import { verifyAuditChain } from "@/src/server/audit";
import { loadPluginsFile } from "@/src/server/config";
import { fiscalWindow, yearChoices } from "@/src/server/fiscal";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { getSettings } from "@/src/server/settings";
import { listActiveUsers, loadRoles } from "@/src/server/users";
import { hasRole } from "@/src/server/workflow";
import { getLocale } from "@/src/server/locale";
import { messages } from "@/src/shared/messages";

export default async function SettingsPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const m = messages(locale);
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
      <h1>{m.settings}</h1>
      <p className="lede">
        {locale === "en"
          ? `${m.fiscalYear(windowInfo.current)} is current. ${m.fiscalYear(windowInfo.oldestEditable)} and later can be updated. ${m.fiscalYear(windowInfo.newestLocked)} and earlier stay read-only.`
          : `いまは${m.fiscalYear(windowInfo.current)}です。${m.fiscalYear(windowInfo.oldestEditable)}以降は更新できます。${m.fiscalYear(windowInfo.newestLocked)}以前は残したまま参照のみです。`}
      </p>
      <div className="grid-2" style={{ marginTop: 16 }}>
        {admin ? (
          <SettingsForm initial={settings} />
        ) : (
          <section className="card">
            <h2>{m.currentValues}</h2>
            <dl className="facts">
              <dt>{m.retention}</dt>
              <dd>{settings.retentionYears}</dd>
              <dt>{m.fiscalStart}</dt>
              <dd>{settings.fiscalYearStartMonth}</dd>
              <dt>{m.managerApproval}</dt>
              <dd>{settings.requireManagerApproval ? m.required : m.off}</dd>
              <dt>{m.legalPublication}</dt>
              <dd>{settings.requireLegalForPublication ? m.required : m.off}</dd>
              <dt>{m.typeContribution}</dt>
              <dd>{settings.contributionSimpleRoute ? m.contributionCompletes : m.legalPublication}</dd>
              <dt>{m.demoModeSetting}</dt>
              <dd>{settings.demoMode ? m.on : m.off}</dd>
            </dl>
          </section>
        )}
        <section className="card">
          <h2>{m.definitionFiles}</h2>
          <p>{m.definitionHelp}</p>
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
          {chain ? <p>{chain.ok ? m.auditOk(chain.count) : m.auditBroken}</p> : null}
        </section>
      </div>
      {admin ? (
        <section className="card" style={{ marginTop: 16 }}>
          <h2>{m.archive}</h2>
          <p>{m.archiveHelp}</p>
          <ArchiveForm years={years} current={windowInfo.current} archives={archives} localArchive={localArchive} />
        </section>
      ) : null}
      {admin ? <RoleAssign people={people} /> : null}
    </>
  );
  });
}

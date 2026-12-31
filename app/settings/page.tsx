// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { InfoTip } from "@/components/info-tip";
import { AccountBoard } from "@/components/account-board";
import { RoleBoard } from "@/components/role-board";
import { ArchiveForm } from "@/components/archive-form";
import { BackupPanel } from "@/components/backup-panel";
import { SettingsForm } from "@/components/settings-form";
import { SmtpPanel } from "@/components/smtp-panel";
import { can } from "@/src/server/authorize";
import { listManagedUsers } from "@/src/server/accounts";
import { listArchives } from "@/src/server/archive";
import { verifyAuditChain } from "@/src/server/audit";
import { loadPluginsFile, loadRolesFile } from "@/src/server/config";
import { fiscalWindow, yearChoices } from "@/src/server/fiscal";
import { smtpStatus } from "@/src/plugins/notifier/smtp";
import { listDatabaseCopies, replicaDestination } from "@/src/server/backup";
import { databasePath, sql } from "@/src/server/db";
import { listRoleOptions } from "@/src/server/roles";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { loadModules } from "@/src/server/modules";
import { getSettings } from "@/src/server/settings";
import { getLocale } from "@/src/server/locale";
import { messages } from "@/src/shared/messages";
import { opensSettings } from "@/src/shared/navigation";

export default async function SettingsPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await requireActor();
  const m = messages(locale);
  if (!opensSettings(actor.capabilities)) {
    return (
      <>
        <h1>{m.pageSettings}</h1>
        <p>{m.settingsDenied}</p>
      </>
    );
  }
  const settings = await getSettings();
  const windowInfo = fiscalWindow(settings);
  const chain = await verifyAuditChain();
  const archives = await listArchives();
  const years = yearChoices(settings, "search");
  const localArchive = loadPluginsFile().archive === "local-dir";
  const people = can(actor, "users.manage") || can(actor, "users.roles.assign") ? await listManagedUsers(actor) : null;
  const roleOptions = await listRoleOptions({ query: sql });
  const smtp = smtpStatus(loadPluginsFile().notifier);
  return (
    <>
      <div className="heading-row">
        <h1>{m.pageSettings}</h1>
        <InfoTip text={m.tipHash} />
      </div>
      <p className="muted">{m.fiscalYear(windowInfo.current)}</p>
      {can(actor, "settings.manage") ? (
        <div className="grid-2" style={{ marginTop: 16 }}>
          <SettingsForm initial={settings} modules={loadModules()} />
          <section className="card">
            <h2>{m.definitionFiles}</h2>
            <p>{m.definitionHelp}</p>
            <ul>
              <li>config/site.yaml</li>
              <li>config/auth.yaml</li>
              <li>config/plugins.yaml</li>
              <li>config/qualification.yaml</li>
              <li>config/inquiry-categories.yaml</li>
              <li>config/ticket-conversion.yaml</li>
              <li>config/project-insight.yaml</li>
              <li>config/project-review.yaml</li>
              <li>config/workflows/</li>
              <li>config/forms/</li>
              <li>config/templates/</li>
              <li>config/import-profiles/default.yaml</li>
              <li>content/ja/, content/en/</li>
            </ul>
            <p>{chain.ok ? m.auditOk(chain.count) : m.auditBroken}</p>
          </section>
        </div>
      ) : null}
      {can(actor, "archive.manage") ? (
        <section className="card" style={{ marginTop: 16 }}>
          <h2>{m.archive}</h2>
          <p>{m.archiveHelp}</p>
          <ArchiveForm years={years} current={windowInfo.current} archives={archives} localArchive={localArchive} />
        </section>
      ) : null}
      {can(actor, "settings.manage") ? (
        <BackupPanel destination={replicaDestination(databasePath())} copies={listDatabaseCopies(databasePath())} m={m} locale={locale} />
      ) : null}
      {can(actor, "settings.manage") ? <SmtpPanel status={smtp} /> : null}
      {people ? <AccountBoard people={people} roleOptions={roleOptions} currentUserId={actor.id} own={[...actor.capabilities]} /> : null}
      {can(actor, "roles.manage") ? <RoleBoard roles={roleOptions} baseline={loadRolesFile().baseline} own={[...actor.capabilities]} /> : null}
    </>
  );
  });
}

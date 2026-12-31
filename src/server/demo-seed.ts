// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { appendAudit } from "./audit";
import { createManualAmount } from "./amounts";
import { createApplication, getApplication, saveApplication, transitionApplication } from "./applications";
import { loadAuthFile, loadForm, loadWorkflow } from "./config";
import { sql, withTransaction } from "./db";
import { AppError } from "./errors";
import { currentFiscalYear } from "./fiscal";
import { moduleEnabled } from "./modules";
import { writeUserRoles } from "./roles";
import { getSettings, updateSettings } from "./settings";
import { actorOf, insertDemoUsers } from "./users";

export function demoSeedEnabledFor(flag: string | undefined, provider: "dev" | "oidc"): boolean {
  const value = (flag ?? "").trim().toLowerCase();
  if (provider === "oidc") return false;
  return value === "true" || value === "1" || value === "on";
}

export function demoSeedEnabled(): boolean {
  return demoSeedEnabledFor(process.env.OSPO_SEED_DEMO, loadAuthFile().provider);
}

export async function seedDemoIfEmpty(): Promise<void> {
  if (!demoSeedEnabled()) {
    await bootstrapAdminIfEmpty();
    return;
  }
  const existing = await sql<{ n: number }>("select count(*)::int as n from users");
  if (Number(existing[0]?.n ?? 0) > 0) return;
  await sql("select pg_advisory_lock(481516234)").catch(() => undefined);
  try {
    const again = await sql<{ n: number }>("select count(*)::int as n from users");
    if (Number(again[0]?.n ?? 0) > 0) return;
    await insertDemoUsers();
    await showEveryStage();
    const { seedDemoTraining } = await import("./training");
    await seedDemoTraining();
    const { seedDemoPrereview } = await import("./prereview");
    await seedDemoPrereview();
    const { seedDemoTicket } = await import("./tickets");
    await seedDemoTicket();
    if (moduleEnabled("events")) {
      const { seedDemoEvents } = await import("./events");
      await seedDemoEvents();
    }
    await seedShowcase();
  } finally {
    await sql("select pg_advisory_unlock(481516234)").catch(() => undefined);
  }
}

export async function showEveryStage(): Promise<void> {
  const settings = await getSettings();
  await updateSettings({
    ...settings,
    requireManagerApproval: true,
    education: { ...settings.education, requiredContributionFirst: true, requiredPublication: true, requiredQualification: true },
    prereview: { ...settings.prereview, qualificationManagerConsent: true },
    events: { ...settings.events, managerApproval: true },
  });
}

async function userCount(): Promise<number> {
  const rows = await sql<{ n: number }>("select count(*)::int as n from users");
  return Number(rows[0]?.n ?? 0);
}

async function bootstrapAdminIfEmpty(): Promise<void> {
  const email = (process.env.OSPO_BOOTSTRAP_ADMIN_EMAIL ?? "").trim().toLowerCase();
  if (!email) return;
  if (!email.includes("@")) throw new AppError("OSPO_BOOTSTRAP_ADMIN_EMAIL が不正です", 500, "bootstrap");
  if ((await userCount()) > 0) return;
  const name = (process.env.OSPO_BOOTSTRAP_ADMIN_NAME ?? "").trim() || email;
  await sql("select pg_advisory_lock(481516234)").catch(() => undefined);
  try {
    if ((await userCount()) > 0) return;
    const id = randomUUID();
    await withTransaction(async (tx) => {
      await tx.query(
        `insert into users (id, email, name, role, department, password_hash)
         values ($1, $2, $3, 'admin', '', null)`,
        [id, email, name],
      );
      await writeUserRoles(tx, { userId: id, roles: ["admin"], assignedBy: null });
    });
  } finally {
    await sql("select pg_advisory_unlock(481516234)").catch(() => undefined);
  }
}

async function seedShowcase(): Promise<void> {
  const settings = await getSettings();
  const year = currentFiscalYear(new Date(), settings.fiscalYearStartMonth);
  const tanaka = actorOf("tanaka");
  const suzuki = actorOf("suzuki");
  const sato = actorOf("sato");
  const takahashi = actorOf("takahashi");

  await createApplication({
    actor: tanaka,
    type: "contribution",
    fiscalYear: year,
    submit: false,
    data: {
      title: "READMEの誤記を直す",
      projectName: "example-cli",
      repositoryUrl: "https://example.com/example-cli",
      contributionType: "docs",
      description: "インストール手順のコマンドが古いので、現行の手順に直して上流へ出します。",
      purpose: "新しく参加した人が同じところで止まらないようにするためです。",
      estimatedHours: 2,
      claDcoConfirmed: true,
      confidentialClear: true,
    },
  });

  await createApplication({
    actor: tanaka,
    type: "publication",
    fiscalYear: year,
    submit: true,
    data: publication({
      title: "メトリクス収集ライブラリの公開",
      projectName: "tiny-metrics",
      description: "サービス共通の計測ライブラリを、サンプルを除いて公開します。",
      purpose: "同じ計測を各チームが書き直さなくて済むようにするためです。",
    }),
  });

  const contribution = await createApplication({
    actor: tanaka,
    type: "contribution",
    fiscalYear: year,
    submit: true,
    data: {
      title: "接続断の再試行を上流へ出す",
      projectName: "queue-js",
      repositoryUrl: "https://example.com/queue-js",
      contributionType: "bugfix",
      description: "一時的な接続断でジョブが落ちるため、短い再試行を追加するパッチです。",
      purpose: "夜間バッチの手戻りを減らすためです。",
      estimatedHours: 6,
      claDcoConfirmed: true,
      confidentialClear: true,
    },
  });
  let detail = await getApplication(suzuki, contribution.id);
  await transitionApplication({
    actor: suzuki,
    applicationId: contribution.id,
    action: "approve",
    lockVersion: detail.lockVersion,
    comment: "業務影響があるので進めてください",
  });

  const legal = await createApplication({
    actor: tanaka,
    type: "publication",
    fiscalYear: year,
    submit: true,
    data: publication({
      title: "サンプルデータセットの公開",
      projectName: "sample-rides",
      description: "匿名化した移動のサンプルを、学習用に公開します。",
      purpose: "社外の再現実験に使える最小データを置くためです。",
      thirdPartyCode: "none",
    }),
  });
  detail = await getApplication(suzuki, legal.id);
  await transitionApplication({ actor: suzuki, applicationId: legal.id, action: "approve", lockVersion: detail.lockVersion, comment: "" });
  detail = await getApplication(sato, legal.id);
  await transitionApplication({ actor: sato, applicationId: legal.id, action: "approve", lockVersion: detail.lockVersion, comment: "公開範囲は問題ありません" });

  const done = await createApplication({
    actor: tanaka,
    type: "publication",
    fiscalYear: year,
    submit: true,
    data: publication({
      title: "社内CLIの公開",
      projectName: "desk-cli",
      description: "社内向けに作った作業CLIから、社名の出ない部分だけを切り出して公開します。",
      purpose: "同じ作業をしている他のチームが使えるようにするためです。",
    }),
  });
  detail = await getApplication(suzuki, done.id);
  await transitionApplication({ actor: suzuki, applicationId: done.id, action: "approve", lockVersion: detail.lockVersion, comment: "" });
  detail = await getApplication(sato, done.id);
  await transitionApplication({ actor: sato, applicationId: done.id, action: "approve", lockVersion: detail.lockVersion, comment: "" });
  detail = await getApplication(takahashi, done.id);
  await transitionApplication({ actor: takahashi, applicationId: done.id, action: "approve", lockVersion: detail.lockVersion, comment: "MITで問題ありません" });

  const returnedData = publication({
    title: "デザイン指針の公開",
    projectName: "ink-guidelines",
    description: "色と余白のルールを公開します。",
    purpose: "外部の共同開発先と見た目を揃えるためです。",
  });
  const returned = await createApplication({
    actor: tanaka,
    type: "publication",
    fiscalYear: year,
    submit: true,
    data: returnedData,
  });
  detail = await getApplication(suzuki, returned.id);
  await transitionApplication({
    actor: suzuki,
    applicationId: returned.id,
    action: "send_back",
    lockVersion: detail.lockVersion,
    comment: "誰向けの公開か、概要に一文足してください",
  });
  detail = await getApplication(tanaka, returned.id);
  await saveApplication({
    actor: tanaka,
    applicationId: returned.id,
    fiscalYear: year,
    lockVersion: detail.lockVersion,
    data: { ...returnedData, description: "社外の共同開発先向けに、色と余白のルールを公開します。" },
  });

  await createManualAmount(sato, {
    fiscalYear: year,
    category: "sponsor",
    title: "社内勉強会の協賛",
    counterparty: "Developer Meetup",
    amountJpy: 50000,
    occurredOn: `${year}-05-20`,
    referenceNo: "HAND-2026-1",
    note: "会計システムから転記",
  });
  await createManualAmount(sato, {
    fiscalYear: year - 1,
    category: "exhibit",
    title: "技術書典の展示",
    counterparty: "Tech Book Fest",
    amountJpy: 120000,
    occurredOn: `${year - 1}-11-02`,
    referenceNo: "HAND-2025-4",
    note: "",
  });

  await insertHistorical(year);
  const { requestYearlyArchive } = await import("./archive");
  await requestYearlyArchive({ actor: actorOf("yamada"), fiscalYear: year });
  await requestYearlyArchive({ actor: actorOf("yamada"), fiscalYear: year - settings.retentionYears });
}

function publication(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    projectName: "project",
    repositoryUrl: "https://example.com/project",
    license: "MIT",
    description: "概要",
    purpose: "目的",
    containsCompanyCode: true,
    thirdPartyCode: "dependency",
    confidentialClear: true,
    copyrightClear: true,
    patentClear: true,
    plannedDate: "2026-12-01",
    ...overrides,
  };
}

async function insertHistorical(currentYear: number): Promise<void> {
  const settings = await getSettings();
  const fiscalYear = currentYear - settings.retentionYears;
  const workflow = loadWorkflow("publication");
  const form = loadForm(workflow.form);
  const tanaka = actorOf("tanaka");
  const suzuki = actorOf("suzuki");
  const id = randomUUID();
  const data = publication({
    title: "旧年度の公開記録",
    projectName: "legacy-script",
    description: "保持期間を過ぎた記録です。内容は残っていますが、変更はできません。",
    purpose: "過去の公開判断をあとから確認できるようにするためです。",
    plannedDate: `${fiscalYear}-06-01`,
  });
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into applications (
        id, type, title, applicant_id, manager_id, fiscal_year, status, current_version, lock_version,
        policy, workflow_snapshot, form_snapshot, updated_at
      ) values ($1,'publication',$2,$3,$4,$5,'completed',1,1,$6::jsonb,$7::jsonb,$8::jsonb, now() - interval '400 days')`,
      [
        id,
        String(data.title),
        tanaka.id,
        suzuki.id,
        fiscalYear,
        JSON.stringify({ managerRequired: true, legalRequired: true }),
        JSON.stringify(workflow),
        JSON.stringify(form),
      ],
    );
    await tx.query(
      `insert into application_versions (id, application_id, version_number, data, created_by, reason)
       values ($1,$2,1,$3::jsonb,$4,'initial')`,
      [randomUUID(), id, JSON.stringify(data), tanaka.id],
    );
    await appendAudit(tx, {
      entityType: "application",
      entityId: id,
      actorUserId: tanaka.id,
      action: "create",
      toStatus: "completed",
      comment: "過去年度の記録",
      payload: { historical: true, fiscalYear },
    });
  });
}

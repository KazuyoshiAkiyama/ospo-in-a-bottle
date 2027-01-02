// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, test } from "node:test";
import ExcelJS from "exceljs";
import PizZip from "pizzip";
import { archiveTargetById, getArchiveTarget } from "../src/plugins/index";
import {
  ensureAuditDigests,
  storeLocalArchives,
  listArchives,
  openArchiveDownload,
  requestYearlyArchive,
  tokyoDate,
} from "../src/server/archive";
import { createApplication, getApplication, transitionApplication } from "../src/server/applications";
import { verifyAuditChain } from "../src/server/audit";
import { loadExportTemplate, loadPluginsFile } from "../src/server/config";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { loadExportRecords, renderExport } from "../src/server/export";
import { claimNextJob, enqueueJob, runDueJobs } from "../src/server/jobs";
import { getSettings } from "../src/server/settings";
import { actorOf, fiscalYearNow, publication, resetDb } from "./helpers";

let archiveDir = "";

beforeEach(async () => {
  await resetDb();
  if (archiveDir) await rm(archiveDir, { recursive: true, force: true });
  archiveDir = await mkdtemp(path.join(tmpdir(), "ospo-archive-"));
  process.env.OSPO_ARCHIVE_DIR = archiveDir;
});

function zipText(bytes: Buffer): string {
  const zip = new PizZip(bytes);
  return Object.keys((zip as unknown as { files: Record<string, unknown> }).files)
    .map((name) => {
      try {
        return zip.file(name)?.asText() ?? "";
      } catch {
        return "";
      }
    })
    .join("\n");
}

async function oneApplication(title = "社内CLIの公開") {
  const year = await fiscalYearNow();
  const created = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: year,
    submit: true,
    data: publication({ title }),
  });
  return { id: created.id, year };
}

test("Excel テンプレートの見出しは export.yaml と一致する", async () => {
  const spec = loadExportTemplate();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(path.join(process.cwd(), "config", "templates", spec.excel));
  const sheet = workbook.getWorksheet(spec.sheet);
  assert.ok(sheet);
  const headers = spec.columns.map((_, index) => String(sheet.getRow(1).getCell(index + 1).value ?? ""));
  assert.deepEqual(headers, spec.columns.map((column) => column.header));
});

test("OSPO は一覧を Excel と CSV と JSON で書き出し、メールは出さない", async () => {
  const created = await oneApplication();
  const records = await loadExportRecords(actorOf("sato"), { q: "社内CLI" });
  assert.equal(records.length, 1);
  assert.equal(records[0]?.id, created.id);
  assert.equal(records[0]?.applicantName, "Misaki Tanaka");
  assert.equal(records[0]?.applicantDepartment, "開発部");
  assert.equal(records[0]?.applicantRole, "申請者");
  const xlsx = await renderExport(records, "xlsx");
  const csv = await renderExport(records, "csv");
  const json = await renderExport(records, "json");
  assert.match(zipText(xlsx.body), /社内CLIの公開/);
  assert.match(csv.body.toString("utf8"), /件名/);
  assert.match(csv.body.toString("utf8"), /社内CLIの公開/);
  assert.match(json.body.toString("utf8"), /社内CLIの公開/);
  for (const body of [zipText(xlsx.body), csv.body.toString("utf8"), json.body.toString("utf8")]) {
    assert.equal(body.includes("@example.com"), false);
    assert.equal(body.includes("tanaka@"), false);
  }
});

test("1件の申請はテンプレートの Word になる", async () => {
  const created = await oneApplication();
  const records = await loadExportRecords(actorOf("tanaka"), { id: created.id }, true);
  const docx = await renderExport(records, "docx");
  const text = zipText(docx.body);
  assert.match(text, /社内CLIの公開/);
  assert.match(text, /Misaki Tanaka/);
  assert.match(text, /開発部/);
  assert.equal(text.includes("{title}"), false);
  assert.equal(text.includes("@example.com"), false);
});

test("書き出せる申請は、読める申請と同じである", async () => {
  const mine = await oneApplication("自分の申請");
  const other = await createApplication({ actor: actorOf("suzuki"), type: "publication", fiscalYear: mine.year, submit: false, data: publication({ title: "他人の下書き" }) });
  const ids = async (user: Parameters<typeof actorOf>[0], id?: string) => (await loadExportRecords(actorOf(user), id ? { id } : {})).map((record) => record.id);
  assert.deepEqual(await ids("tanaka"), [mine.id]);
  assert.deepEqual(await ids("tanaka", other.id), []);
  assert.equal((await ids("sato")).length, 2);
});

test("管理者以外は年度の写しを作れない", async () => {
  const year = await fiscalYearNow();
  await assert.rejects(
    () => requestYearlyArchive({ actor: actorOf("sato"), fiscalYear: year }),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
});

test("SKIP LOCKED の列は先に入れたジョブから取り、同じ年度の待ちは増やさない", async () => {
  const first = await enqueueJob("yearly-archive", { fiscalYear: 2026 });
  const again = await enqueueJob("yearly-archive", { fiscalYear: 2026 });
  const other = await enqueueJob("yearly-archive", { fiscalYear: 2025 });
  assert.equal(again.id, first.id);
  assert.equal(again.created, false);
  const claimed = await claimNextJob();
  const next = await claimNextJob();
  const empty = await claimNextJob();
  assert.equal(claimed?.id, first.id);
  assert.equal(next?.id, other.id);
  assert.equal(empty, null);
});

test("年度の写しは Excel と Word と manifest を含み、ポータルの申請は残る", async () => {
  const created = await oneApplication();
  const before = await sql<{ n: number }>("select count(*)::int as n from applications");
  const stored = await requestYearlyArchive({ actor: actorOf("yamada"), fiscalYear: created.year });
  assert.equal(stored.purpose, "yearly");
  assert.equal(stored.target, "local-dir");
  const download = await openArchiveDownload(actorOf("yamada"), stored.id);
  const zip = new PizZip(download.bytes);
  const manifestText = zip.file("manifest.json")?.asText() ?? "";
  const manifest = JSON.parse(manifestText) as {
    purpose: string;
    fiscalYear: number;
    files: { path: string; sha256: string; bytes: number }[];
  };
  assert.equal(manifest.purpose, "yearly");
  assert.equal(manifest.fiscalYear, created.year);
  const paths = manifest.files.map((file) => file.path);
  assert.equal(paths.includes("applications.xlsx"), true);
  assert.equal(paths.includes("applications.csv"), true);
  assert.equal(paths.includes("applications.json"), true);
  assert.equal(paths.includes(`word/${created.id}.docx`), true);
  for (const file of manifest.files) {
    const body = Buffer.from(zip.file(file.path)?.asUint8Array() ?? []);
    assert.equal(body.length, file.bytes);
    assert.equal(createHash("sha256").update(body).digest("hex"), file.sha256);
  }
  const packed = zipText(download.bytes);
  assert.equal(packed.includes("@example.com"), false);
  assert.match(packed, /社内CLIの公開/);
  const after = await sql<{ n: number; status: string }>("select count(*)::int as n, min(status) as status from applications");
  assert.equal(Number(before[0]?.n), Number(after[0]?.n));
  const detail = await getApplication(actorOf("tanaka"), created.id);
  assert.equal(detail.status, "manager_review");
  const listed = await listArchives();
  assert.equal(listed[0]?.sha256, stored.sha256);
});

test("参照のみの旧年度も写しにでき、ポータルでは変更できない", async () => {
  const settings = await getSettings();
  const year = (await fiscalYearNow()) - settings.retentionYears;
  const { loadForm, loadWorkflow } = await import("../src/server/config");
  const workflow = loadWorkflow("publication");
  const form = loadForm(workflow.form);
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  await sql(
    `insert into applications (
      id, type, title, applicant_id, manager_id, fiscal_year, status, current_version, lock_version,
      policy, workflow_snapshot, form_snapshot
    ) values ($1,'publication',$2,$3,$4,$5,'completed',1,1,$6::jsonb,$7::jsonb,$8::jsonb)`,
    [
      id,
      "旧年度の公開記録",
      actorOf("tanaka").id,
      actorOf("suzuki").id,
      year,
      JSON.stringify({ managerRequired: true, legalRequired: true }),
      JSON.stringify(workflow),
      JSON.stringify(form),
    ],
  );
  await sql(
    `insert into application_versions (id, application_id, version_number, data, created_by, reason)
     values ($1,$2,1,$3::jsonb,$4,'initial')`,
    ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", id, JSON.stringify(publication({ title: "旧年度の公開記録" })), actorOf("tanaka").id],
  );
  const stored = await requestYearlyArchive({ actor: actorOf("yamada"), fiscalYear: year });
  const download = await openArchiveDownload(actorOf("yamada"), stored.id);
  assert.match(zipText(download.bytes), /旧年度の公開記録/);
  const detail = await getApplication(actorOf("tanaka"), id);
  assert.equal(detail.title, "旧年度の公開記録");
  assert.equal(detail.fiscalYearLocked, true);
  await assert.rejects(
    () =>
      transitionApplication({
        actor: actorOf("suzuki"),
        applicationId: id,
        action: "approve",
        lockVersion: detail.lockVersion,
      }),
    (error: unknown) => error instanceof AppError && error.status === 403 && error.message.includes("参照のみ"),
  );
});

test("日次の監査ダイジェストは保管先へ書き、連鎖はデータベースのまま", async () => {
  await oneApplication();
  await ensureAuditDigests(new Date(Date.now() + 86_400_000));
  await runDueJobs();
  const listed = await listArchives();
  const digest = listed.find((item) => item.purpose === "audit-digest");
  assert.ok(digest);
  const download = await openArchiveDownload(actorOf("yamada"), digest.id);
  const body = JSON.parse(download.bytes.toString("utf8")) as {
    purpose: string;
    date: string;
    chain: { ok: boolean; count: number };
    events: { actorName: string; actorDepartment: string; actorRole: string }[];
  };
  assert.equal(body.purpose, "audit-digest");
  assert.equal(body.date, tokyoDate());
  assert.equal(body.chain.ok, true);
  assert.equal(body.events.some((event) => event.actorName === "Misaki Tanaka" && event.actorDepartment === "開発部"), true);
  assert.equal(download.bytes.toString("utf8").includes("@example.com"), false);
  assert.equal((await verifyAuditChain()).ok, true);
});

test("フォルダーを失っても、写しはデータベースから取り出せる", async () => {
  const { year } = await oneApplication();
  const stored = await requestYearlyArchive({ actor: actorOf("yamada"), fiscalYear: year });
  await sql("delete from archive_contents");
  await storeLocalArchives();
  await rm(archiveDir, { recursive: true, force: true });
  const download = await openArchiveDownload(actorOf("yamada"), stored.id);
  assert.equal(createHash("sha256").update(download.bytes).digest("hex"), stored.sha256);
});

test("止まっていた日の監査ダイジェストも作り、失敗した日はすぐには繰り返さない", async () => {
  const day = 86_400_000;
  const start = Date.now();
  const dates = async () =>
    (await sql<{ date: string }>("select payload->>'date' as date from jobs where kind = 'audit-digest' order by date")).map((row) => row.date);
  await ensureAuditDigests(new Date(start));
  await runDueJobs();
  await ensureAuditDigests(new Date(start + 3 * day));
  await ensureAuditDigests(new Date(start + 3 * day));
  assert.deepEqual(await dates(), [-1, 0, 1, 2].map((age) => tokyoDate(new Date(start + age * day))));
  await sql("update jobs set status = 'failed', created_at = $1 where status = 'queued'", [new Date(start + 3 * day - 60_000).toISOString()]);
  await ensureAuditDigests(new Date(start + 3 * day));
  assert.equal((await dates()).length, 4);
});

test("後の日が成功しても、失敗した日の監査ダイジェストを作り直す", async () => {
  const day = 86_400_000;
  const start = Date.now();
  await ensureAuditDigests(new Date(start));
  await runDueJobs();
  await ensureAuditDigests(new Date(start + day));
  await sql("update jobs set status = 'failed', created_at = $1 where status = 'queued'", [new Date(start + 2 * day - 60_000).toISOString()]);
  await ensureAuditDigests(new Date(start + 2 * day));
  await runDueJobs();
  await ensureAuditDigests(new Date(start + 2 * day + 3_600_000));
  await runDueJobs();
  const done = await sql<{ date: string }>("select payload->>'date' as date from jobs where kind = 'audit-digest' and status = 'done' order by date");
  assert.deepEqual(done.map((row) => row.date), [-1, 0, 1].map((age) => tokyoDate(new Date(start + age * day))));
});

test("監査ダイジェストが増えても、年度の写しは一覧に残る", async () => {
  const { year } = await oneApplication();
  const yearly = await requestYearlyArchive({ actor: actorOf("yamada"), fiscalYear: year });
  await sql("update archive_objects set created_at = $1", [new Date(Date.now() - 1000).toISOString()]);
  for (let age = 0; age < 13; age += 1) {
    await ensureAuditDigests(new Date(Date.now() + age * 86_400_000));
    await runDueJobs();
  }
  const listed = await listArchives();
  assert.equal(listed.length, 13);
  assert.ok(listed.some((item) => item.id === yearly.id));
});

test("保管先は設定で選び、Azure と SharePoint はモックで送る", async () => {
  assert.equal(loadPluginsFile().archive, "local-dir");
  assert.equal(getArchiveTarget().id, "local-dir");
  const local = await getArchiveTarget().put({
    purpose: "yearly",
    fiscalYear: 2026,
    filename: "fy2026-sample.zip",
    bytes: Buffer.from("zip"),
    contentType: "application/zip",
  });
  assert.equal(local.key, "yearly/fy2026/fy2026-sample.zip");
  assert.equal((await readFile(path.join(archiveDir, local.key))).toString(), "zip");

  const azureCalls: { url: string; auth: string | null; blobType: string | null }[] = [];
  const azure = archiveTargetById("azure-blob", {
    azure: {
      account: "ospoarchive",
      token: async () => "token-1",
      fetchImpl: async (input, init) => {
        const headers = new Headers(init?.headers);
        azureCalls.push({
          url: String(input),
          auth: headers.get("authorization"),
          blobType: headers.get("x-ms-blob-type"),
        });
        return new Response("", { status: 201 });
      },
    },
  });
  const stored = await azure.put({
    purpose: "yearly",
    fiscalYear: 2026,
    filename: "fy2026-sample.zip",
    bytes: Buffer.from("zip"),
    contentType: "application/zip",
  });
  assert.equal(stored.key, "yearly/fy2026/fy2026-sample.zip");
  assert.equal(azureCalls[0]?.url, "https://ospoarchive.blob.core.windows.net/archive-fy2026/yearly/fy2026/fy2026-sample.zip");
  assert.equal(azureCalls[0]?.auth, "Bearer token-1");
  assert.equal(azureCalls[0]?.blobType, "BlockBlob");

  await assert.rejects(
    () =>
      archiveTargetById("sharepoint", { sharepoint: { siteId: "", driveId: "" } }).put({
        purpose: "audit-digest",
        fiscalYear: 2026,
        filename: "audit-digest-2026-12-16.json",
        bytes: Buffer.from("{}"),
        contentType: "application/json",
      }),
    (error: unknown) => error instanceof AppError && error.message.includes("TODO"),
  );

  const graphCalls: string[] = [];
  const sharepoint = archiveTargetById("sharepoint", {
    sharepoint: {
      siteId: "site-1",
      driveId: "drive-1",
      token: async () => "graph-token",
      fetchImpl: async (input) => {
        graphCalls.push(String(input));
        return new Response("{}", { status: 201 });
      },
    },
  });
  await sharepoint.put({
    purpose: "audit-digest",
    fiscalYear: 2026,
    filename: "audit-digest-2026-12-16.json",
    bytes: Buffer.from("{}"),
    contentType: "application/json",
  });
  assert.equal(
    graphCalls[0],
    "https://graph.microsoft.com/v1.0/sites/site-1/drives/drive-1/root:/audit-digest/audit-digest-2026-12-16.json:/content",
  );
});

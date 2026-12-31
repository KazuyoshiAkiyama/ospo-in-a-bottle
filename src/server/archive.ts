// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import path from "node:path";
import PizZip from "pizzip";
import { getArchiveTarget } from "../plugins";
import { readLocalArchive } from "../plugins/archive/local-dir";
import type { ArchivePurpose, StoredArchive } from "../plugins/types";
import { appendAudit, verifyAuditChain } from "./audit";
import { sha256 } from "./csv";
import { sql, withTransaction, type Queryable } from "./db";
import { AppError } from "./errors";
import { loadExportRecords, recordToDocx, recordsToCsv, recordsToJson, recordsToXlsx, type ExportRecord } from "./export";
import { currentFiscalYear } from "./fiscal";
import type { JobView } from "./jobs";
import { enqueueJob, getJob, doneOrTriedWithinAnHour, runDueJobs } from "./jobs";
import { getSettings } from "./settings";
import type { Actor } from "./types";
import { sanitizeDisplayName } from "./users";
import { requireCapability } from "./authorize";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ArchiveListItem = {
  id: string;
  purpose: ArchivePurpose;
  purposeLabel: string;
  fiscalYear: number | null;
  key: string;
  sha256: string;
  bytes: number;
  target: string;
  createdAt: string;
};

type ArchiveRow = {
  id: string;
  purpose: ArchivePurpose;
  fiscal_year: number | null;
  target: string;
  object_key: string;
  sha256: string;
  byte_size: number;
  created_at: unknown;
};

function assertYear(year: number): void {
  if (!Number.isInteger(year) || year < 1990 || year > 2200) throw new AppError("年度が不正です", 400, "validation");
}

export function tokyoDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function stamp(now = new Date()): string {
  return now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

type ManifestFile = { path: string; bytes: number; sha256: string };

function entry(filePath: string, bytes: Buffer): ManifestFile {
  return { path: filePath, bytes: bytes.length, sha256: sha256(bytes) };
}

export async function buildYearlyZip(fiscalYear: number): Promise<{ zip: Buffer; fileCount: number }> {
  assertYear(fiscalYear);
  const records = await loadExportRecords({ fiscalYear }, true);
  const files: { path: string; body: Buffer }[] = [
    { path: "applications.xlsx", body: await recordsToXlsx(records) },
    { path: "applications.csv", body: Buffer.from(recordsToCsv(records), "utf8") },
    { path: "applications.json", body: Buffer.from(recordsToJson(records), "utf8") },
  ];
  for (const record of [...records].sort((a, b) => a.id.localeCompare(b.id))) {
    files.push({ path: `word/${record.id}.docx`, body: recordToDocx(record) });
  }
  const listed = files.map((file) => entry(file.path, file.body));
  const manifest = {
    purpose: "yearly",
    fiscalYear,
    createdAt: new Date().toISOString(),
    note: "ポータルの写しです。元の申請は削除しません。",
    files: listed,
  };
  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  const zip = new PizZip();
  for (const file of files) zip.file(file.path, file.body);
  zip.file("manifest.json", manifestBytes);
  return { zip: zip.generate({ type: "nodebuffer" }), fileCount: listed.length + 1 };
}

type DigestEvent = {
  at: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorName: string;
  actorDepartment: string;
  actorRole: string;
  fromStatus: string | null;
  toStatus: string | null;
  comment: string;
};

export async function buildAuditDigest(date: string): Promise<Buffer> {
  const chain = await verifyAuditChain();
  const head = await sql<{ last_hash: string }>("select last_hash from audit_chain where id = 1");
  const events = await sql<{
    event_at: unknown;
    action: string;
    entity_type: string;
    entity_id: string | null;
    from_status: string | null;
    to_status: string | null;
    comment: string;
    actor_name: string | null;
    actor_department: string | null;
    actor_role: string | null;
  }>(
    `select e.event_at, e.action, e.entity_type, e.entity_id, e.from_status, e.to_status, e.comment,
            u.name as actor_name, u.department as actor_department, u.role as actor_role
     from audit_events e
     left join users u on u.id = e.actor_user_id
     where date(e.event_at, '+9 hours') = $1
     order by e.seq`,
    [date],
  );
  const body = {
    purpose: "audit-digest",
    date,
    chain: { ok: chain.ok, count: chain.count, head: head[0]?.last_hash ?? "GENESIS" },
    events: events.map((event): DigestEvent => ({
      at: event.event_at instanceof Date ? event.event_at.toISOString() : String(event.event_at ?? ""),
      action: event.action,
      entityType: event.entity_type,
      entityId: event.entity_id,
      actorName: event.actor_name ? sanitizeDisplayName(event.actor_name) : "",
      actorDepartment: event.actor_department ?? "",
      actorRole: event.actor_role ?? "",
      fromStatus: event.from_status,
      toStatus: event.to_status,
      comment: event.comment,
    })),
  };
  return Buffer.from(`${JSON.stringify(body, null, 2)}\n`, "utf8");
}

async function remember(input: {
  jobId: string;
  purpose: ArchivePurpose;
  fiscalYear: number | null;
  stored: StoredArchive;
  actorUserId: string | null;
  action: string;
  bytes: Buffer;
}): Promise<void> {
  const id = randomUUID();
  const target = getArchiveTarget().id;
  await withTransaction(async (tx) => {
    await tx.query(
      `insert into archive_objects (id, purpose, fiscal_year, target, object_key, sha256, byte_size, job_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, input.purpose, input.fiscalYear, target, input.stored.key, input.stored.sha256, input.stored.bytes, input.jobId],
    );
    if (target === "local-dir") await saveContents(tx, id, input.bytes);
    await appendAudit(tx, {
      entityType: "archive",
      entityId: id,
      actorUserId: input.actorUserId,
      action: input.action,
      payload: {
        purpose: input.purpose,
        fiscalYear: input.fiscalYear,
        key: input.stored.key,
        sha256: input.stored.sha256,
      },
    });
  });
}

export async function performJob(job: JobView): Promise<void> {
  if (job.kind === "yearly-archive") {
    const fiscalYear = Number(job.payload.fiscalYear);
    assertYear(fiscalYear);
    const built = await buildYearlyZip(fiscalYear);
    const stored = await getArchiveTarget().put({
      purpose: "yearly",
      fiscalYear,
      filename: `fy${fiscalYear}-${stamp()}.zip`,
      bytes: built.zip,
      contentType: "application/zip",
    });
    const actor = typeof job.payload.requestedBy === "string" ? job.payload.requestedBy : null;
    await remember({ jobId: job.id, purpose: "yearly", fiscalYear, stored, bytes: built.zip, actorUserId: actor, action: "archive" });
    return;
  }
  if (job.kind === "audit-digest") {
    const date = String(job.payload.date ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AppError("日付が不正です", 400, "validation");
    const bytes = await buildAuditDigest(date);
    const settings = await getSettings();
    const fiscalYear = currentFiscalYear(new Date(`${date}T12:00:00+09:00`), settings.fiscalYearStartMonth);
    const stored = await getArchiveTarget().put({
      purpose: "audit-digest",
      fiscalYear,
      filename: `audit-digest-${date}.json`,
      bytes,
      contentType: "application/json; charset=utf-8",
    });
    await remember({ jobId: job.id, purpose: "audit-digest", fiscalYear, stored, bytes, actorUserId: null, action: "audit_digest" });
    return;
  }
  throw new AppError("未知のジョブです", 500, "job");
}

export async function requestYearlyArchive(input: { actor: Actor; fiscalYear: number }): Promise<ArchiveListItem> {
  if (input.actor.stage === "preview") {
    throw new AppError("プレビューでは変更できません。公開された画面で操作してください。", 403, "preview_readonly");
  }
  requireCapability(input.actor, "archive.manage", "年度の写しを作成する権限がありません");
  assertYear(input.fiscalYear);
  const job = await enqueueJob("yearly-archive", { fiscalYear: input.fiscalYear, requestedBy: input.actor.id });
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const current = await getJob(job.id);
    if (!current || current.status === "done" || current.status === "failed") break;
    if (current.status === "queued") await runDueJobs();
    else await new Promise((resolve) => setTimeout(resolve, 25));
  }
  const finished = await getJob(job.id);
  if (!finished || finished.status !== "done") {
    throw new AppError(finished?.lastError || "アーカイブに失敗しました", 500, "archive_failed");
  }
  const stored = await archiveForJob(job.id);
  if (!stored) throw new AppError("アーカイブに失敗しました", 500, "archive_failed");
  return stored;
}

const DAY = 86_400_000;
const CATCH_UP_DAYS = 31;

export async function ensureAuditDigests(now = new Date()): Promise<void> {
  const yesterday = tokyoDate(new Date(now.getTime() - DAY));
  const rows = await sql<{ date: string | null }>("select min(payload->>'date') as date from jobs where kind = 'audit-digest'");
  const first = rows[0]?.date ?? yesterday;
  for (let age = CATCH_UP_DAYS; age >= 1; age -= 1) {
    const date = tokyoDate(new Date(now.getTime() - age * DAY));
    if (date < first && date !== yesterday) continue;
    if (!(await doneOrTriedWithinAnHour("audit-digest", date, now))) await enqueueJob("audit-digest", { date });
  }
}

/** Litestream copies only the database, so the bytes of a local archive are stored in it as well. */
export async function storeLocalArchives(): Promise<void> {
  const missing = await sql<{ id: string; object_key: string; sha256: string }>(
    `select o.id, o.object_key, o.sha256 from archive_objects o
     left join archive_contents c on c.archive_id = o.id
     where o.target = 'local-dir' and c.archive_id is null`,
  );
  for (const { id, object_key, sha256: expected } of missing) {
    const bytes = await readLocalArchive(object_key).catch(() => null);
    if (bytes && sha256(bytes) === expected) await saveContents({ query: sql }, id, bytes);
  }
}

async function saveContents(db: Queryable, archiveId: string, bytes: Buffer): Promise<void> {
  await db.query("insert into archive_contents (archive_id, bytes) values ($1, $2) on conflict do nothing", [archiveId, bytes]);
}

async function archiveForJob(jobId: string): Promise<ArchiveListItem | null> {
  const rows = await sql<ArchiveRow>(
    `select id, purpose, fiscal_year, target, object_key, sha256, byte_size, created_at
     from archive_objects where job_id = $1 order by created_at desc limit 1`,
    [jobId],
  );
  return rows[0] ? toItem(rows[0]) : null;
}

function toItem(row: ArchiveRow): ArchiveListItem {
  return {
    id: row.id,
    purpose: row.purpose,
    purposeLabel: row.purpose === "audit-digest" ? "監査ダイジェスト" : "年度の写し",
    fiscalYear: row.fiscal_year == null ? null : Number(row.fiscal_year),
    key: row.object_key,
    sha256: row.sha256,
    bytes: Number(row.byte_size),
    target: row.target,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at ?? ""),
  };
}

export async function listArchives(): Promise<ArchiveListItem[]> {
  const rows = await sql<ArchiveRow>(
    `select id, purpose, fiscal_year, target, object_key, sha256, byte_size, created_at
     from archive_objects
     where purpose = 'yearly' or id in (select id from archive_objects where purpose = 'audit-digest' order by created_at desc limit 12)
     order by created_at desc`,
  );
  return rows.map(toItem);
}

async function localArchiveBytes(id: string, key: string): Promise<Buffer> {
  const rows = await sql<{ bytes: Uint8Array }>("select bytes from archive_contents where archive_id = $1", [id]);
  return rows[0] ? Buffer.from(rows[0].bytes) : readLocalArchive(key);
}

export async function openArchiveDownload(actor: Actor, id: string): Promise<{ filename: string; bytes: Buffer; contentType: string }> {
  if (actor.stage === "preview") {
    throw new AppError("プレビューでは変更できません。公開された画面で操作してください。", 403, "preview_readonly");
  }
  requireCapability(actor, "archive.manage", "年度の写しを開く権限がありません");
  if (!UUID_RE.test(id)) throw new AppError("写しが見つかりません", 404, "not_found");
  const rows = await sql<{ target: string; object_key: string }>("select target, object_key from archive_objects where id = $1", [id]);
  const row = rows[0];
  if (!row) throw new AppError("写しが見つかりません", 404, "not_found");
  if (row.target !== "local-dir") throw new AppError("この写しは別の保管先にあります", 404, "not_found");
  const bytes = await localArchiveBytes(id, row.object_key);
  const filename = path.basename(row.object_key);
  const contentType = filename.endsWith(".json") ? "application/json; charset=utf-8" : "application/zip";
  return { filename, bytes, contentType };
}

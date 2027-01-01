// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { appendAudit } from "./audit";
import { loadImportProfile } from "./config";
import { parseAmountCsv, sha256, type CsvError } from "./csv";
import { asIso, asNumber, asText, sql, withTransaction } from "./db";
import { AppError, DuplicateImportError } from "./errors";
import { isFiscalYearLocked } from "./fiscal";
import { getSettings } from "./settings";
import type { Actor } from "./types";
import { can } from "./authorize";

export const AMOUNT_CATEGORIES = ["sponsor", "exhibit", "membership"] as const;
export type AmountCategory = (typeof AMOUNT_CATEGORIES)[number];

function isAmountCategory(value: unknown): value is AmountCategory {
  return (AMOUNT_CATEGORIES as readonly unknown[]).includes(value);
}

export type AmountItem = {
  id: string;
  fiscalYear: number;
  category: AmountCategory;
  applicationId: string | null;
  title: string;
  counterparty: string;
  amountJpy: number;
  occurredOn: string;
  referenceNo: string;
  note: string;
  sourceKind: "manual" | "csv";
  sourceLabel: string;
  importedAt: string;
};

export type ImportBatch = {
  id: string;
  filename: string;
  rowCount: number;
  mode: string;
  status: string;
  confirmReason: string;
  importedAt: string;
  profileId: string;
  profileVersion: number;
};

const MAX_BYTES = 1_000_000;
const MAX_ROWS = 5000;

export function canWriteAmounts(actor: Actor): boolean {
  return can(actor, "amounts.manage");
}

export function canViewAmounts(actor: Actor): boolean {
  return can(actor, "amounts.read");
}

function assertAmountsAccess(actor: Actor): void {
  if (!canViewAmounts(actor)) throw new AppError("金額を見る権限がありません", 403, "forbidden");
}

export async function listAmounts(
  actor: Actor,
  filters: { fiscalYear?: number; category?: string; q?: string; applicationId?: string },
): Promise<{ items: AmountItem[]; totalJpy: number }> {
  assertAmountsAccess(actor);
  const params: unknown[] = [];
  const where = ["replaced_at is null"];
  if (filters.fiscalYear && Number.isInteger(filters.fiscalYear)) {
    params.push(filters.fiscalYear);
    where.push(`fiscal_year = $${params.length}`);
  }
  if (filters.applicationId) {
    params.push(filters.applicationId);
    where.push(`application_id = $${params.length}`);
  }
  if (isAmountCategory(filters.category)) {
    params.push(filters.category);
    where.push(`category = $${params.length}`);
  }
  const keyword = filters.q?.trim();
  if (keyword) {
    params.push(`%${keyword.replace(/[\\%_]/g, (char) => `\\${char}`)}%`);
    const mark = `$${params.length}`;
    where.push(`(title ilike ${mark} escape '\\' or counterparty ilike ${mark} escape '\\' or reference_no ilike ${mark} escape '\\')`);
  }
  const rows = await sql<Record<string, unknown>>(
    `select id, fiscal_year, category, title, counterparty, amount_jpy, occurred_on::text as occurred_on,
            reference_no, note, source_kind, source_label, imported_at, application_id
     from amounts
     where ${where.join(" and ")}
     order by occurred_on desc, created_at desc
     limit 500`,
    params,
  );
  const items = rows.map(mapAmount);
  return { items, totalJpy: items.reduce((sum, item) => sum + item.amountJpy, 0) };
}

export async function listImports(actor: Actor): Promise<ImportBatch[]> {
  assertAmountsAccess(actor);
  const rows = await sql<Record<string, unknown>>(
    `select id, filename, row_count, mode, status, confirm_reason, imported_at, profile_id, profile_version
     from amount_imports order by imported_at desc limit 20`,
  );
  return rows.map((row) => ({
    id: String(row.id),
    filename: String(row.filename),
    rowCount: Number(row.row_count),
    mode: String(row.mode),
    status: String(row.status),
    confirmReason: String(row.confirm_reason ?? ""),
    importedAt: asIso(row.imported_at),
    profileId: String(row.profile_id),
    profileVersion: Number(row.profile_version),
  }));
}

export async function createManualAmount(actor: Actor, input: {
  fiscalYear: number;
  category: string;
  title: string;
  counterparty?: string;
  amountJpy: number;
  occurredOn: string;
  referenceNo?: string;
  note?: string;
  applicationId?: string | null;
}): Promise<{ id: string }> {
  if (!canWriteAmounts(actor)) throw new AppError("金額を登録する権限がありません", 403, "forbidden");
  const settings = await getSettings();
  const row = normalizeManual(input, settings);
  const applicationId = input.applicationId || null;
  if ((row.category === "membership") !== Boolean(applicationId)) throw new AppError("完了した入会の申請だけ、支払いを記録できます", 400, "validation");
  if (applicationId) {
    const { getApplication } = await import("./applications");
    const source = await getApplication(actor, applicationId);
    if (source.type !== "community_membership" || source.status !== "completed") throw new AppError("完了した入会の申請だけ、支払いを記録できます", 409, "validation");
    if (!row.referenceNo) throw new AppError("会計システムの番号を入力してください", 400, "validation");
  }
  const id = randomUUID();
  const importedAt = new Date().toISOString();
  await withTransaction(async (tx) => {
    if (applicationId) {
      const recorded = await tx.query("select id from amounts where application_id = $1 and lower(reference_no) = lower($2)", [applicationId, row.referenceNo]);
      if (recorded.length > 0) throw new AppError("同じ番号の支払いは記録済みです", 409, "conflict");
    }
    await tx.query(
      `insert into amounts (
        id, fiscal_year, category, title, counterparty, amount_jpy, occurred_on, reference_no, note,
        source_kind, source_label, imported_at, created_by, application_id
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'manual','手入力',$10,$11,$12)`,
      [id, row.fiscalYear, row.category, row.title, row.counterparty, row.amountJpy, row.occurredOn, row.referenceNo, row.note, importedAt, actor.id, applicationId],
    );
    await appendAudit(tx, {
      entityType: "amount",
      entityId: id,
      actorUserId: actor.id,
      action: "manual_amount",
      payload: { fiscalYear: row.fiscalYear, amountJpy: row.amountJpy, title: row.title, ...(applicationId ? { applicationId, referenceNo: row.referenceNo } : {}) },
    });
  });
  return { id };
}

export async function importAmounts(input: {
  actor: Actor;
  filename: string;
  bytes: Uint8Array;
  confirm: boolean;
  mode: "add" | "replace";
  reason: string;
}): Promise<{ id: string; rowCount: number; replaced: number }> {
  if (!canWriteAmounts(input.actor)) throw new AppError("金額を取り込む権限がありません", 403, "forbidden");
  if (input.bytes.byteLength === 0) throw new AppError("ファイルが空です", 400, "csv_empty");
  if (input.bytes.byteLength > MAX_BYTES) throw new AppError("ファイルが大きすぎます（1MBまで）", 400, "file_too_large");
  const profile = loadImportProfile();
  const text = new TextDecoder("utf-8", { fatal: false }).decode(input.bytes);
  const parsed = parseAmountCsv(text, profile);
  const settings = await getSettings();
  const errors: CsvError[] = [...parsed.errors];
  if (parsed.errors.length === 0) {
    for (const row of parsed.rows) {
      if (isFiscalYearLocked(row.fiscalYear, settings)) {
        errors.push({ row: row.line, message: `${row.fiscalYear}年度は参照のみのため取り込めません` });
      }
    }
  }
  if (errors.length > 0) {
    throw new AppError("ファイルにエラーがあるため、1件も取り込みませんでした", 400, "csv_invalid", { errors: errors.slice(0, 100) });
  }
  if (parsed.rows.length === 0) throw new AppError("データ行がありません", 400, "csv_empty");
  if (parsed.rows.length > MAX_ROWS) throw new AppError(`行数が多すぎます（${MAX_ROWS}行まで）`, 400, "file_too_large");
  const hash = sha256(input.bytes);
  const filename = safeFilename(input.filename);
  const reason = input.reason.trim();
  const importedAt = new Date().toISOString();
  return withTransaction(async (tx) => {
    const existing = await tx.query<{ id: string; filename: string; imported_at: unknown; row_count: number }>(
      `select id, filename, imported_at, row_count
       from amount_imports
       where content_hash = $1 and status = 'committed'
       order by imported_at desc`,
      [hash],
    );
    if (existing.length > 0 && !input.confirm) {
      const previous = existing[0];
      throw new DuplicateImportError({
        id: previous.id,
        filename: previous.filename,
        importedAt: asIso(previous.imported_at),
        rowCount: Number(previous.row_count),
      });
    }
    if (existing.length > 0 && reason.length === 0) {
      throw new AppError("同じファイルを再度取り込む理由を記入してください", 400, "reason_required");
    }
    if (reason.length > 500) throw new AppError("理由が長すぎます", 400, "validation");
    const mode = existing.length > 0 && input.mode === "replace" ? "replace" : "add";
    const replacedIds = mode === "replace" ? existing.map((item) => item.id) : [];
    for (const previousId of replacedIds) {
      await tx.query(`update amounts set replaced_at = $1 where import_id = $2 and replaced_at is null`, [importedAt, previousId]);
      await tx.query(`update amount_imports set status = 'replaced' where id = $1`, [previousId]);
    }
    const importId = randomUUID();
    await tx.query(
      `insert into amount_imports (id, filename, content_hash, profile_id, profile_version, mode, confirm_reason, row_count, imported_by, imported_at, status)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'committed')`,
      [importId, filename, hash, profile.id, profile.version, mode, reason, parsed.rows.length, input.actor.id, importedAt],
    );
    for (const row of parsed.rows) {
      await tx.query(
        `insert into amounts (
          id, fiscal_year, category, title, counterparty, amount_jpy, occurred_on, reference_no, note,
          source_kind, source_label, import_id, imported_at, created_by
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'csv',$10,$11,$12,$13)`,
        [
          randomUUID(),
          row.fiscalYear,
          row.category,
          row.title,
          row.counterparty,
          row.amountJpy,
          row.occurredOn,
          row.referenceNo,
          row.note,
          filename,
          importId,
          importedAt,
          input.actor.id,
        ],
      );
    }
    await appendAudit(tx, {
      entityType: "amount_import",
      entityId: importId,
      actorUserId: input.actor.id,
      action: "import",
      comment: reason,
      payload: { filename, hash, rowCount: parsed.rows.length, mode, replacedIds },
    });
    return { id: importId, rowCount: parsed.rows.length, replaced: replacedIds.length };
  });
}

function normalizeManual(
  input: {
    fiscalYear: number;
    category: string;
    title: string;
    counterparty?: string;
    amountJpy: number;
    occurredOn: string;
    referenceNo?: string;
    note?: string;
  },
  settings: Awaited<ReturnType<typeof getSettings>>,
) {
  if (!Number.isInteger(input.fiscalYear) || input.fiscalYear < 2000 || input.fiscalYear > 2100) {
    throw new AppError("年度が不正です", 400, "validation");
  }
  if (isFiscalYearLocked(input.fiscalYear, settings)) {
    throw new AppError(`${input.fiscalYear}年度は参照のみです`, 403, "fiscal_year_locked");
  }
  if (!isAmountCategory(input.category)) throw new AppError("区分を選んでください", 400, "validation");
  const title = input.title.trim();
  if (!title || title.length > 200) throw new AppError("件名を入力してください", 400, "validation");
  if (!Number.isSafeInteger(input.amountJpy) || input.amountJpy < 0) throw new AppError("金額が不正です", 400, "validation");
  const occurredOn = input.occurredOn.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(occurredOn)) throw new AppError("発生日が不正です", 400, "validation");
  return {
    fiscalYear: input.fiscalYear,
    category: input.category,
    title,
    counterparty: (input.counterparty ?? "").trim().slice(0, 200),
    amountJpy: input.amountJpy,
    occurredOn,
    referenceNo: (input.referenceNo ?? "").trim().slice(0, 80),
    note: (input.note ?? "").trim().slice(0, 500),
  };
}

function mapAmount(row: Record<string, unknown>): AmountItem {
  return {
    id: String(row.id),
    fiscalYear: Number(row.fiscal_year),
    category: isAmountCategory(row.category) ? row.category : "sponsor",
    applicationId: row.application_id == null ? null : String(row.application_id),
    title: String(row.title),
    counterparty: String(row.counterparty ?? ""),
    amountJpy: asNumber(row.amount_jpy),
    occurredOn: asText(row.occurred_on),
    referenceNo: String(row.reference_no ?? ""),
    note: String(row.note ?? ""),
    sourceKind: row.source_kind === "csv" ? "csv" : "manual",
    sourceLabel: String(row.source_label),
    importedAt: asIso(row.imported_at),
  };
}

function safeFilename(name: string): string {
  const base = name.split(/[/\\]/).pop()?.replace(/[\u0000-\u001f]/g, "").trim() ?? "";
  return (base || "import.csv").slice(0, 180);
}

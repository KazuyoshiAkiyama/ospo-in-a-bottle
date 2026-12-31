// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from "node:fs";
import path from "node:path";
import Docxtemplater from "docxtemplater";
import ExcelJS from "exceljs";
import PizZip from "pizzip";
import { replaceableFile } from "./config-files";
import { loadExportTemplate, type ExportColumn } from "./config";
import { sql } from "./db";
import { requireCapability } from "./authorize";
import { AppError } from "./errors";
import { displayValue } from "./forms";
import { textOf } from "../shared/text";
import { formatDateTime, fiscalYearLabel } from "../shared/format";
import { ACTION_LABEL, ROLE_LABEL, STATUS_LABEL, TYPE_LABEL } from "../shared/labels";
import type { Actor, FormSnapshot, Policy } from "./types";
import { chosenManager } from "./managers";
import { sanitizeDisplayName } from "./users";
import { routeSummary } from "./workflow";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ExportFilters = {
  status?: string;
  type?: string;
  applicantId?: string;
  fiscalYear?: number;
  q?: string;
  id?: string;
};

export type ExportRecord = {
  id: string;
  fiscalYear: string;
  typeLabel: string;
  title: string;
  statusLabel: string;
  applicantName: string;
  applicantDepartment: string;
  applicantRole: string;
  managerName: string;
  managerDepartment: string;
  managerRole: string;
  updatedAt: string;
  summary: string;
  route: string;
  history: string;
};

type ExportRow = {
  id: string;
  type: string;
  title: string;
  status: string;
  fiscal_year: number;
  updated_at: unknown;
  policy: unknown;
  form_snapshot: unknown;
  applicant_name: string;
  applicant_department: string;
  applicant_role: string;
  applicant_id: string;
  manager_id: string;
  manager_name: string;
  manager_department: string;
  manager_role: string;
  data: unknown;
};

export function assertCanExport(actor: Actor): void {
  requireCapability(actor, "export.run", "申請を書き出す権限がありません");
}

function parseJson<T>(value: unknown): T {
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      throw new AppError("保存データを読めません", 422, "corrupt");
    }
  }
  if (value == null) throw new AppError("保存データを読めません", 422, "corrupt");
  return value as T;
}

function templatePath(name: string): string {
  return replaceableFile(path.join("templates", path.basename(name)));
}

function summaryOf(form: FormSnapshot | null, data: Record<string, unknown>): string {
  if (!form) return "";
  return form.ui.order
    .map((key) => `${textOf(form.ui.fields[key]?.label, "ja", key)}: ${displayValue(form, key, data[key])}`)
    .join("\n");
}

function roleLabel(role: string): string {
  return ROLE_LABEL[role] ?? role;
}

export async function loadExportRecords(filters: ExportFilters, withHistory = false): Promise<ExportRecord[]> {
  const params: unknown[] = [];
  const where: string[] = ["true"];
  if (filters.id) {
    if (!UUID_RE.test(filters.id)) return [];
    params.push(filters.id);
    where.push(`a.id = $${params.length}`);
  }
  if (filters.status && filters.status in STATUS_LABEL) {
    params.push(filters.status);
    where.push(`a.status = $${params.length}`);
  }
  if (
    filters.type === "contribution" ||
    filters.type === "publication" ||
    filters.type === "event_attendance" ||
    filters.type === "event_talk" ||
    filters.type === "sponsorship"
  ) {
    params.push(filters.type);
    where.push(`a.type = $${params.length}`);
  }
  if (filters.applicantId && UUID_RE.test(filters.applicantId)) {
    params.push(filters.applicantId);
    where.push(`a.applicant_id = $${params.length}`);
  }
  if (filters.fiscalYear && Number.isInteger(filters.fiscalYear)) {
    params.push(filters.fiscalYear);
    where.push(`a.fiscal_year = $${params.length}`);
  }
  const keyword = filters.q?.trim();
  if (keyword) {
    params.push(`%${keyword.replace(/[\\%_]/g, (char) => `\\${char}`)}%`);
    const mark = `$${params.length}`;
    where.push(`(a.title ilike ${mark} escape '\\' or au.name ilike ${mark} escape '\\' or v.data::text ilike ${mark} escape '\\')`);
  }
  const rows = await sql<ExportRow>(
    `select a.id, a.type, a.title, a.status, a.fiscal_year, a.updated_at, a.policy, a.form_snapshot,
            a.applicant_id, a.manager_id, au.name as applicant_name, au.department as applicant_department, au.role as applicant_role,
            mu.name as manager_name, mu.department as manager_department, mu.role as manager_role,
            v.data
     from applications a
     join users au on au.id = a.applicant_id
     join users mu on mu.id = a.manager_id
     left join application_versions v on v.application_id = a.id and v.version_number = a.current_version
     where ${where.join(" and ")}
     order by a.updated_at desc
     limit 5000`,
    params,
  );
  const history = withHistory ? await historyByApplication(rows.map((row) => row.id)) : new Map<string, string>();
  return rows.map((row) => {
    const form = row.form_snapshot ? parseJson<FormSnapshot>(row.form_snapshot) : null;
    const data = row.data ? parseJson<Record<string, unknown>>(row.data) : {};
    const policy = row.policy ? parseJson<Policy>(row.policy) : { managerRequired: true, legalRequired: false };
    const manager = chosenManager(row.applicant_id, row.manager_id);
    return {
      id: row.id,
      fiscalYear: fiscalYearLabel(Number(row.fiscal_year)),
      typeLabel: TYPE_LABEL[row.type] ?? row.type,
      title: row.title,
      statusLabel: STATUS_LABEL[row.status] ?? row.status,
      applicantName: sanitizeDisplayName(row.applicant_name),
      applicantDepartment: row.applicant_department,
      applicantRole: roleLabel(row.applicant_role),
      managerName: manager ? sanitizeDisplayName(row.manager_name) : "",
      managerDepartment: manager ? row.manager_department : "",
      managerRole: manager ? roleLabel(row.manager_role) : "",
      updatedAt: formatDateTime(row.updated_at instanceof Date ? row.updated_at : String(row.updated_at ?? "")),
      summary: summaryOf(form, data),
      route: routeSummary(policy),
      history: history.get(row.id) ?? "",
    };
  });
}

async function historyByApplication(ids: string[]): Promise<Map<string, string>> {
  const grouped = new Map<string, string>();
  if (ids.length === 0) return grouped;
  const rows = await sql<{ application_id: string; action: string; comment: string; created_at: unknown; actor_name: string | null }>(
    `select e.entity_id as application_id, e.action, e.comment, e.event_at as created_at, u.name as actor_name
     from audit_events e
     left join users u on u.id = e.actor_user_id
     where e.entity_type = 'application' and e.entity_id = any($1::uuid[])
     order by e.seq`,
    [ids],
  );
  for (const row of rows) {
    const when = formatDateTime(row.created_at instanceof Date ? row.created_at : String(row.created_at ?? ""));
    const line = `${when} ${row.actor_name ? sanitizeDisplayName(row.actor_name) : "—"} ${ACTION_LABEL[row.action] ?? row.action}${row.comment ? ` ${row.comment}` : ""}`;
    const current = grouped.get(row.application_id);
    grouped.set(row.application_id, current ? `${current}\n${line}` : line);
  }
  return grouped;
}

function cell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

export function recordsToCsv(records: ExportRecord[], columns: ExportColumn[] = loadExportTemplate().columns): string {
  const lines = [columns.map((column) => cell(column.header)).join(",")];
  for (const record of records) {
    const values = record as unknown as Record<string, string>;
    lines.push(columns.map((column) => cell(values[column.key] ?? "")).join(","));
  }
  return `\uFEFF${lines.join("\n")}\n`;
}

export function recordsToJson(records: ExportRecord[], columns: ExportColumn[] = loadExportTemplate().columns): string {
  const rows = records.map((record) => {
    const values = record as unknown as Record<string, string>;
    return Object.fromEntries(columns.map((column) => [column.header, values[column.key] ?? ""]));
  });
  return `${JSON.stringify(rows, null, 2)}\n`;
}

export async function recordsToXlsx(records: ExportRecord[]): Promise<Buffer> {
  const spec = loadExportTemplate();
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.readFile(templatePath(spec.excel));
  } catch {
    throw new AppError("Excel テンプレートがありません", 500, "template");
  }
  const sheet = workbook.getWorksheet(spec.sheet) ?? workbook.worksheets[0];
  if (!sheet) throw new AppError("Excel テンプレートにシートがありません", 500, "template");
  const header = sheet.getRow(1);
  const expected = spec.columns.map((column) => column.header);
  const actual = expected.map((_, index) => String(header.getCell(index + 1).value ?? "").trim());
  if (actual.join("\n") !== expected.join("\n")) {
    throw new AppError("Excel テンプレートの見出しが config/templates/export.yaml と一致しません", 500, "template");
  }
  for (const record of records) {
    const values = record as unknown as Record<string, string>;
    sheet.addRow(spec.columns.map((column) => values[column.key] ?? ""));
  }
  const out = await workbook.xlsx.writeBuffer();
  return Buffer.from(out);
}

export function recordToDocx(record: ExportRecord): Buffer {
  const spec = loadExportTemplate();
  let raw: Buffer;
  try {
    raw = readFileSync(templatePath(spec.word));
  } catch {
    throw new AppError("Word テンプレートがありません", 500, "template");
  }
  const zip = new PizZip(raw);
  const doc = new Docxtemplater(zip, { paragraphLoop: true, linebreaks: true, stripInvalidXMLChars: true });
  doc.render(record);
  return doc.getZip().generate({ type: "nodebuffer" });
}

export async function renderExport(
  records: ExportRecord[],
  format: string,
): Promise<{ body: Buffer; contentType: string; filename: string }> {
  if (format === "csv") {
    return { body: Buffer.from(recordsToCsv(records), "utf8"), contentType: "text/csv; charset=utf-8", filename: "applications.csv" };
  }
  if (format === "json") {
    return {
      body: Buffer.from(recordsToJson(records), "utf8"),
      contentType: "application/json; charset=utf-8",
      filename: "applications.json",
    };
  }
  if (format === "xlsx") {
    return {
      body: await recordsToXlsx(records),
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      filename: "applications.xlsx",
    };
  }
  if (format === "docx") {
    if (records.length !== 1) throw new AppError("Word は1件の申請です", 400, "validation");
    return {
      body: recordToDocx(records[0] as ExportRecord),
      contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      filename: "application.docx",
    };
  }
  throw new AppError("書き出しの形式が不正です", 400, "validation");
}

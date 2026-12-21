// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import type { ImportProfile } from "./config";

export type CsvError = { row: number | null; message: string };
export type AmountRow = {
  fiscalYear: number;
  category: "sponsor" | "exhibit";
  title: string;
  counterparty: string;
  amountJpy: number;
  occurredOn: string;
  referenceNo: string;
  note: string;
  line: number;
};

export type ParsedCsv = { rows: AmountRow[]; errors: CsvError[] };

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function parseCsv(text: string): { line: number; cells: string[] }[] {
  const source = text.replace(/^\uFEFF/, "");
  const rows: { line: number; cells: string[] }[] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
          continue;
        }
        inQuotes = false;
        continue;
      }
      if (char === "\n") line += 1;
      field += char;
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === ",") {
      row.push(field);
      field = "";
      continue;
    }
    if (char === "\r") continue;
    if (char === "\n") {
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) rows.push({ line: rowLine, cells: row });
      row = [];
      field = "";
      line += 1;
      rowLine = line;
      continue;
    }
    field += char;
  }
  if (inQuotes) {
    throw Object.assign(new Error("CSVの引用符が閉じられていません"), { code: "csv_syntax" });
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== "")) rows.push({ line: rowLine, cells: row });
  }
  return rows;
}

export function parseAmountCsv(text: string, profile: ImportProfile): ParsedCsv {
  let table: { line: number; cells: string[] }[];
  try {
    table = parseCsv(text);
  } catch (error) {
    return { rows: [], errors: [{ row: null, message: error instanceof Error ? error.message : "CSVを読めません" }] };
  }
  if (table.length === 0) return { rows: [], errors: [{ row: null, message: "ファイルが空です" }] };
  const header = table[0].cells.map((cell) => cell.trim().toLowerCase());
  const index = new Map<string, number>();
  const errors: CsvError[] = [];
  for (const [field, column] of Object.entries(profile.columns)) {
    const hits = column.header
      .map((name) => header.findIndex((cell) => cell === name.trim().toLowerCase()))
      .filter((found) => found >= 0);
    if (hits.length > 1) errors.push({ row: table[0].line, message: `${column.header[0]} の列が重複しています` });
    else if (hits.length === 1) index.set(field, hits[0]);
    else if (column.required) errors.push({ row: table[0].line, message: `必須の列がありません: ${column.header[0]}` });
  }
  if (errors.length > 0) return { rows: [], errors };
  const rows: AmountRow[] = [];
  for (const record of table.slice(1)) {
    const cell = (field: string) => {
      const at = index.get(field);
      return at === undefined ? "" : (record.cells[at] ?? "").trim();
    };
    const rowErrors = validateRow(cell, profile, record.line);
    if (rowErrors.length > 0) {
      errors.push(...rowErrors);
      continue;
    }
    rows.push({
      fiscalYear: Number(cell("fiscal_year").replace(/年度$/, "")),
      category: profile.categoryMap[cell("category").toLowerCase()],
      title: cell("title"),
      counterparty: cell("counterparty"),
      amountJpy: Number(cell("amount_jpy").replace(/[¥￥,\s]/g, "")),
      occurredOn: cell("occurred_on").replace(/\//g, "-"),
      referenceNo: cell("reference_no"),
      note: cell("note"),
      line: record.line,
    });
  }
  return { rows, errors: errors.slice(0, 100) };
}

function validateRow(cell: (field: string) => string, profile: ImportProfile, line: number): CsvError[] {
  const errors: CsvError[] = [];
  const fiscal = cell("fiscal_year").replace(/年度$/, "");
  if (!/^\d{4}$/.test(fiscal) || Number(fiscal) < 2000 || Number(fiscal) > 2100) {
    errors.push({ row: line, message: "年度は2000から2100の4桁です" });
  }
  const category = profile.categoryMap[cell("category").toLowerCase()];
  if (!category) errors.push({ row: line, message: `区分が不正です: ${cell("category") || "空欄"}` });
  if (!cell("title")) errors.push({ row: line, message: "件名が空です" });
  if (cell("title").length > 200) errors.push({ row: line, message: "件名が長すぎます" });
  const amountRaw = cell("amount_jpy").replace(/[¥￥,\s]/g, "");
  if (!/^\d+$/.test(amountRaw)) errors.push({ row: line, message: `金額が不正です: ${cell("amount_jpy") || "空欄"}` });
  const date = cell("occurred_on").trim().replace(/\//g, "-");
  if (!isRealDate(date)) errors.push({ row: line, message: `発生日が不正です: ${cell("occurred_on") || "空欄"}` });
  return errors;
}

function isRealDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

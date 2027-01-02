// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import PizZip from "pizzip";
import { loadExportTemplate } from "../src/server/config";

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function paragraph(text: string, heading = false): string {
  const size = heading ? "36" : "22";
  return `<w:p><w:r><w:rPr><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}

async function buildExcel(dir: string): Promise<void> {
  const spec = loadExportTemplate();
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(spec.sheet);
  sheet.addRow(spec.columns.map((column) => column.header));
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  spec.columns.forEach((column, index) => {
    sheet.getColumn(index + 1).width = Math.min(40, Math.max(14, column.header.length * 2 + 4));
  });
  await workbook.xlsx.writeFile(path.join(dir, spec.excel));
}

function buildWord(dir: string): void {
  const spec = loadExportTemplate();
  const lines = [
    paragraph("申請書", true),
    paragraph("{title}", true),
    ...spec.columns
      .filter((column) => column.key !== "title" && column.key !== "summary")
      .map((column) => paragraph(`${column.header}: {${column.key}}`)),
    paragraph("経路: {route}"),
    paragraph("内容", true),
    paragraph("{summary}"),
    paragraph("履歴", true),
    paragraph("{history}"),
  ];
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${lines.join("\n    ")}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/>
    </w:sectPr>
  </w:body>
</w:document>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
</w:styles>`;
  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
  );
  zip.file("word/styles.xml", styles);
  zip.file("word/document.xml", document);
  writeFileSync(path.join(dir, spec.word), zip.generate({ type: "nodebuffer" }));
}

type BoothSheet = { name: string; columns: [string, number][]; rows: string[][] };

const BOOTH: Record<"ja" | "en", BoothSheet[]> = {
  ja: [
    { name: "展示内容", columns: [["項目", 24], ["内容", 70]], rows: [["イベント名"], ["会期"], ["ブース番号・広さ"], ["展示の目的"], ["展示するもの"], ["配布物"], ["責任者・連絡先"]] },
    { name: "機材・什器", columns: [["品名", 30], ["数量", 10], ["用意する人", 20], ["搬入日", 16], ["返却・搬出日", 16], ["電源（W）", 12], ["備考", 40]], rows: [["ノートPC"], ["モニター"], ["電源タップ"]] },
    { name: "会場で借りるもの", columns: [["品名", 30], ["数量", 10], ["費用", 14], ["申込期限", 16], ["申込状況", 16], ["備考", 40]], rows: [["机"], ["椅子"], ["パネル"]] },
    { name: "体制・シフト", columns: [["日付", 16], ["開始", 12], ["終了", 12], ["担当者", 24], ["役割", 24], ["備考", 40]], rows: [] },
  ],
  en: [
    { name: "Exhibit", columns: [["Item", 24], ["Details", 70]], rows: [["Event"], ["Dates"], ["Booth number and size"], ["Purpose"], ["What we show"], ["Handouts"], ["Person in charge and contact"]] },
    { name: "Equipment", columns: [["Item", 30], ["Quantity", 10], ["Provided by", 20], ["Delivery date", 16], ["Return date", 16], ["Power (W)", 12], ["Remarks", 40]], rows: [["Laptop"], ["Monitor"], ["Power strip"]] },
    { name: "Rented at the venue", columns: [["Item", 30], ["Quantity", 10], ["Cost", 14], ["Order by", 16], ["Order status", 16], ["Remarks", 40]], rows: [["Table"], ["Chair"], ["Panel"]] },
    { name: "Staff and shifts", columns: [["Date", 16], ["Start", 12], ["End", 12], ["Person", 24], ["Role", 24], ["Remarks", 40]], rows: [] },
  ],
};

async function buildBooth(dir: string, locale: "ja" | "en"): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.created = workbook.modified = new Date("2027-01-02T00:00:00Z");
  for (const { name, columns, rows } of BOOTH[locale]) {
    const sheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }], pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    sheet.columns = columns.map(([header, width]) => ({ header, width }));
    sheet.getRow(1).font = { bold: true };
    rows.forEach((row) => sheet.addRow(row));
    for (let line = 1; line <= Math.max(rows.length + 1, 16); line += 1) {
      columns.forEach((_, index) => {
        const cell = sheet.getCell(line, index + 1);
        cell.border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
        cell.alignment = { wrapText: true, vertical: "top" };
      });
    }
  }
  await workbook.xlsx.writeFile(path.join(dir, `booth-plan-${locale}.xlsx`));
}

async function main(): Promise<void> {
  const dir = path.join(process.cwd(), "config", "templates");
  await buildExcel(dir);
  buildWord(dir);
  const downloads = path.join(process.cwd(), "public", "templates");
  mkdirSync(downloads, { recursive: true });
  await buildBooth(downloads, "ja");
  await buildBooth(downloads, "en");
}

void main();

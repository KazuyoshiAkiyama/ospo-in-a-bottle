// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { LocalizedFormView } from "@/src/shared/form-ui";
import { filesOfField } from "@/src/shared/form-values";
import type { Locale } from "@/src/shared/locale";
import { messages, statusLabel, typeLabel } from "@/src/shared/messages";
import type { DemoApplication } from "./seed";

/** The library is large, so the demo loads it when the user exports. */
export async function demoExport(items: DemoApplication[], ui: LocalizedFormView | null, locale: Locale): Promise<void> {
  const { default: ExcelJS } = await import("exceljs/dist/exceljs.min.js");
  const m = messages(locale);
  const keys = ui ? ui.order.filter((key) => key !== "title") : [];
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(m.navRequests);
  sheet.addRow([m.title, m.type, m.status, m.applicant, ...keys.map((key) => ui!.fields[key].label)]).font = { bold: true };
  for (const item of items) {
    const cells = keys.map((key) => {
      const value = item.data[key];
      const added = (item.addedFiles ?? []).filter((entry) => entry.field === key).map((entry) => entry.file);
      if (Array.isArray(value) || added.length > 0) return [...(Array.isArray(value) ? value.map((entry) => (typeof entry === "string" ? entry : entry.name)) : []), ...filesOfField(added).map((file) => file.name)].join("\n");
      if (typeof value === "boolean") return value ? m.yesNo : m.noNo;
      return ui!.fields[key].options?.find((option) => option.value === value)?.label ?? value ?? "";
    });
    sheet.addRow([item.title, typeLabel(item.type, locale), statusLabel(item.status, locale), item.applicantName, ...cells]);
  }
  sheet.columns.forEach((column) => { column.width = 24; });
  const url = URL.createObjectURL(new Blob([await workbook.xlsx.writeBuffer()]));
  const link = document.createElement("a");
  link.href = url;
  link.download = "applications.xlsx";
  link.click();
  URL.revokeObjectURL(url);
}

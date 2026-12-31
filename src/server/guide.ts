// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { ModuleId } from "../../modules/manifests";
import { LOCALES, type Locale } from "../shared/locale";
import { GUIDE_FILE, orgDirectory } from "./config-files";
import { moduleEnabled } from "./modules";

const PAGE_MODULE: Record<string, ModuleId> = { requests: "requests", "event-requests": "events" };

export type GuidePage = { slug: string; title: string; body: string; language: Locale };

type Source = { slug: string; order: string; files: Partial<Record<Locale, string>> };

function pagesIn(directory: string | null): Map<string, Source> {
  const pages = new Map<string, Source>();
  for (const locale of LOCALES) {
    const folder = directory && path.join(directory, locale);
    if (!folder || !existsSync(folder)) continue;
    for (const name of readdirSync(folder)) {
      const match = GUIDE_FILE.exec(name);
      if (!match) continue;
      const page = pages.get(match[1]) ?? { slug: match[1], order: name, files: {} };
      page.files[locale] = path.join(folder, name);
      pages.set(match[1], page);
    }
  }
  return pages;
}

export function guidePages(locale: Locale): GuidePage[] {
  const defaults = pagesIn(path.join(process.cwd(), "content"));
  const replacements = pagesIn(orgDirectory("content"));
  const sources = new Map([...defaults, ...replacements]);
  const shown = [...sources.values()].filter(({ slug }) => !(slug in PAGE_MODULE) || moduleEnabled(PAGE_MODULE[slug]));
  return shown.sort((a, b) => a.order.localeCompare(b.order, "en", { numeric: true })).flatMap((source) => read(source, locale) ?? []);
}

function read({ slug, files }: Source, locale: Locale): GuidePage | null {
  const language = files[locale] ? locale : LOCALES.find((item) => files[item]);
  if (!language) return null;
  const text = readFileSync(files[language]!, "utf8").replace(/^(\s*<!--[\s\S]*?-->)+/, "").trim();
  if (!text) return null;
  const [, title, body] = /^# +(.+)\n?([\s\S]*)$/.exec(text) ?? [null, slug, text];
  return { slug, title: title.trim(), body: body.trim(), language };
}

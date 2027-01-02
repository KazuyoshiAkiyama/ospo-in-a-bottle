// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { ExternalLink } from "@/components/external-link";
import { filesOfField, urlsOf } from "@/src/shared/form-values";
import { localizeDisplayValue } from "@/src/shared/form-ui";
import type { Locale } from "@/src/shared/locale";
import { safeHttpUrl } from "@/src/shared/safe-url";

type Field = { widget?: string; options?: { value: string; label: unknown }[] } | undefined;

export function FieldValueView({ field, data, name, shown, locale, fileHref }: { field: Field; data: Record<string, unknown>; name: string; shown: string; locale: Locale; fileHref?: (id: string) => string }) {
  const files = field?.widget === "files" ? filesOfField(data[name]) : [];
  const urls = field?.widget === "urls" ? urlsOf(data, name) : [];
  if (files.length > 0) return <ul className="plain">{files.map((file) => <li key={file.id}>{fileHref ? <a href={fileHref(file.id)}>{file.name}</a> : file.name}</li>)}</ul>;
  if (urls.length > 0) return <ul className="plain">{urls.map((url) => <li key={url}>{safeHttpUrl(url) ? <ExternalLink href={url}>{url}</ExternalLink> : url}</li>)}</ul>;
  return <span className="pre-line">{localizeDisplayValue(field, shown, locale)}</span>;
}

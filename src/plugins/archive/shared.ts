// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import path from "node:path";
import { sha256 } from "../../server/csv";
import { AppError } from "../../server/errors";
import type { ArchiveObject, StoredArchive } from "../types";

export function safeBasename(filename: string): string {
  const base = path.basename(filename);
  if (!base || base === "." || base === ".." || base !== filename) {
    throw new AppError("ファイル名が不正です", 400, "validation");
  }
  return base;
}

export function objectKey(object: ArchiveObject): string {
  const name = safeBasename(object.filename);
  if (object.purpose === "audit-digest") return `audit-digest/${name}`;
  if (!object.fiscalYear) throw new AppError("年度が不正です", 400, "validation");
  return `yearly/fy${object.fiscalYear}/${name}`;
}

export function storedFrom(key: string, bytes: Buffer): StoredArchive {
  return { key, sha256: sha256(bytes), bytes: bytes.length };
}

export async function identityToken(resource: string, clientId: string, fetchImpl: typeof fetch): Promise<string> {
  const url = new URL("http://169.254.169.254/metadata/identity/oauth2/token");
  url.searchParams.set("api-version", "2018-02-01");
  url.searchParams.set("resource", resource);
  if (clientId) url.searchParams.set("client_id", clientId);
  const response = await fetchImpl(url, { headers: { Metadata: "true" } });
  if (!response.ok) throw new AppError("マネージド ID のトークンを取得できません", 500, "archive_token");
  const body = (await response.json().catch(() => null)) as { access_token?: string } | null;
  if (!body?.access_token) throw new AppError("マネージド ID のトークンを取得できません", 500, "archive_token");
  return body.access_token;
}

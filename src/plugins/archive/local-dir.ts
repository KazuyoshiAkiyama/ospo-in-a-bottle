// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { AppError } from "../../server/errors";
import type { ArchiveTarget } from "../types";
import { objectKey, storedFrom } from "./shared";

export function archiveDirectory(): string {
  const configured = process.env.OSPO_ARCHIVE_DIR?.trim();
  if (configured) return configured;
  return path.join(tmpdir(), "ospo-archive");
}

export function resolveArchivePath(key: string, directory = archiveDirectory()): string {
  const root = path.resolve(directory);
  const full = path.resolve(root, key);
  if (full !== root && !full.startsWith(root + path.sep)) {
    throw new AppError("パスが不正です", 400, "validation");
  }
  return full;
}

export function localDirTarget(directory = archiveDirectory()): ArchiveTarget {
  return {
    id: "local-dir",
    async put(object) {
      const key = objectKey(object);
      const full = resolveArchivePath(key, directory);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, object.bytes);
      return storedFrom(key, object.bytes);
    },
  };
}

export async function readLocalArchive(key: string): Promise<Buffer> {
  try {
    return await readFile(resolveArchivePath(key));
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("写しのファイルが見つかりません", 404, "not_found");
  }
}

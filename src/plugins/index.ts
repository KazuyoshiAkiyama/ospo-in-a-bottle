// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { loadPluginsFile } from "../server/config";
import { assertOutsideTransaction } from "../server/db";
import { AppError } from "../server/errors";
import { azureBlobTarget, type AzureBlobDeps } from "./archive/azure-blob";
import { localDirTarget } from "./archive/local-dir";
import { sharePointTarget, type SharePointDeps } from "./archive/sharepoint";
import { logNotifier } from "./notifier/log";
import { smtpNotifier } from "./notifier/smtp";
import type { ArchiveTarget, Notifier } from "./types";

export function getNotifier(): Notifier {
  const { notifier } = loadPluginsFile();
  if (notifier === "log") return logNotifier;
  if (notifier === "smtp") return smtpNotifier;
  throw new AppError(`未対応の通知プラグインです: ${notifier}`, 500, "plugin");
}

export function archiveTargetById(
  id: string,
  options: { directory?: string; azure?: AzureBlobDeps; sharepoint?: SharePointDeps } = {},
): ArchiveTarget {
  if (id === "local-dir") return localDirTarget(options.directory);
  if (id === "azure-blob") return azureBlobTarget(options.azure);
  if (id === "sharepoint") return sharePointTarget(options.sharepoint);
  throw new AppError(`未対応のアーカイブ先です: ${id}`, 500, "plugin");
}

export function getArchiveTarget(): ArchiveTarget {
  return archiveTargetById(loadPluginsFile().archive);
}

export async function safeNotify(event: Parameters<Notifier["notify"]>[0]): Promise<void> {
  assertOutsideTransaction();
  try {
    await getNotifier().notify(event);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "notify failed");
  }
}

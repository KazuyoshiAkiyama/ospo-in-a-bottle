// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Capability } from "../shared/capabilities";

export type NotifyEvent = {
  userId?: string | null;
  /** Everyone who does the work of this capability. */
  capability?: Capability | null;
  title: string;
  body: string;
  href?: string | null;
};

export interface Notifier {
  readonly id: string;
  notify(event: NotifyEvent): Promise<void>;
}

export type ArchivePurpose = "yearly" | "audit-digest";

export type ArchiveObject = {
  purpose: ArchivePurpose;
  fiscalYear: number | null;
  filename: string;
  bytes: Buffer;
  contentType: string;
};

export type StoredArchive = {
  key: string;
  sha256: string;
  bytes: number;
};

/** 年度の写しと監査ダイジェストの保管先。config/plugins.yaml の archive で選ぶ。 */
export interface ArchiveTarget {
  readonly id: string;
  put(object: ArchiveObject): Promise<StoredArchive>;
}

/** 書き出しの実体は config/templates と src/server/export.ts。 */
export interface Exporter {
  readonly id: string;
}

/** リポジトリ情報の取得。MVP では実装を同梱しない。 */
export interface RepositoryProvider {
  readonly id: string;
}

export type InsightSourceResult = {
  source: string;
  ok: boolean;
  skipped?: boolean;
  data: Record<string, unknown>;
  error?: string;
};

/** 読み取り専用のプロジェクト指標。リポジトリ参照とは別の差し込み口。 */
export interface ProjectInsightProvider {
  readonly id: string;
  collect(input: { repoUrl: string }): Promise<InsightSourceResult>;
}

export type NotifyEvent = {
  userId?: string | null;
  role?: string | null;
  title: string;
  body: string;
  href?: string | null;
};

export interface Notifier {
  readonly id: string;
  notify(event: NotifyEvent): Promise<void>;
}

/** 年度末のアーカイブ先。MVP では実装を同梱しない。 */
export interface ArchiveTarget {
  readonly id: string;
}

/** Excel / Word などの書き出し。MVP では実装を同梱しない。 */
export interface Exporter {
  readonly id: string;
}

/** リポジトリ情報の取得。MVP では実装を同梱しない。 */
export interface RepositoryProvider {
  readonly id: string;
}

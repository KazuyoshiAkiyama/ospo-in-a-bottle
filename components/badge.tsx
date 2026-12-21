// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export function Badge({ status, children }: { status: string; children: React.ReactNode }) {
  return <span className={`badge badge-${status}`}>{children}</span>;
}

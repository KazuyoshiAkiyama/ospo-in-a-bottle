// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { ReactNode } from "react";

/** `why` tells the reader why they can see other people's items. */
export function TitledSection({ title, count, why, empty, children }: { title: string; count: number; why: string; empty: string; children: ReactNode }) {
  return (
    <section className="stack" style={{ marginTop: 20 }} aria-label={title}>
      <h2>
        {title}
        {count > 0 ? <span className="count">{count}</span> : null}
      </h2>
      <p className="muted">{why}</p>
      {count === 0 ? <p className="muted">{empty}</p> : children}
    </section>
  );
}

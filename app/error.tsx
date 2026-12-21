"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useMessages } from "@/components/locale";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const m = useMessages();
  return (
    <section className="card">
      <h1>{m.errorTitle}</h1>
      <button className="btn" type="button" onClick={() => reset()}>
        {m.reload}
      </button>
    </section>
  );
}

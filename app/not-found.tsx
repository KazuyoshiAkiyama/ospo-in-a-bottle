// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { getLocale } from "@/src/server/locale";
import { messages } from "@/src/shared/messages";

export default async function NotFound() {
  const m = messages(await getLocale());
  return (
    <section className="card">
      <h1>{m.notFound}</h1>
      <Link href="/">{m.navHome}</Link>
    </section>
  );
}

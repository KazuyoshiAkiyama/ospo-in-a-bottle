// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import type { Locale } from "@/src/shared/locale";
import { messages } from "@/src/shared/messages";

export function QueueSwitch({ queue, locale }: { queue: boolean; locale: Locale }) {
  const m = messages(locale);
  return (
    <nav className="queue-switch" aria-label={m.navRequests}>
      <Link href="/applications" aria-current={queue ? undefined : "page"}>
        {m.all}
      </Link>
      <Link href="/applications?queue=review" aria-current={queue ? "page" : undefined}>
        {m.navToReview}
      </Link>
    </nav>
  );
}

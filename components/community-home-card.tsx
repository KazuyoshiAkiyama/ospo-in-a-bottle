// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { GlyphIcon } from "@/components/community-glyphs";
import type { Locale } from "@/src/shared/locale";
import { messages } from "@/src/shared/messages";

export function CommunityHomeCard({ locale, unread }: { locale: Locale; unread: number }) {
  const m = messages(locale);
  return (
    <Link className="card cm-home" href="/community">
      <GlyphIcon name="chat" />
      <strong>{m.navCommunity}</strong>
      {unread > 0 ? (
        <span className="count" aria-label={m.cmUnread}>
          {unread}
        </span>
      ) : null}
      <span aria-hidden="true">›</span>
    </Link>
  );
}

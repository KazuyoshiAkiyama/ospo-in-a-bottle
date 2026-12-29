// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { ReactNode } from "react";

export type Glyph =
  | "reply"
  | "edit"
  | "trash"
  | "flag"
  | "pin"
  | "eyeOff"
  | "eye"
  | "lock"
  | "unlock"
  | "bell"
  | "bellOff"
  | "link"
  | "search"
  | "send"
  | "back"
  | "chat";

const GLYPHS: Record<Glyph, ReactNode> = {
  reply: <path d="M9 7 4 12l5 5M4 12h9a7 7 0 0 1 7 7v1" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />,
  trash: <path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" />,
  flag: <path d="M6 21V4M6 4h11l-2 4 2 4H6" />,
  pin: <path d="M9 4h6l-1 6 3 3H7l3-3-1-6zM12 13v7" />,
  eyeOff: <path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM4 4l16 16" />,
  eye: <path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z" />,
  lock: <path d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z" />,
  unlock: <path d="M7 11V8a5 5 0 0 1 9.5-2M6 11h12v9H6z" />,
  bell: <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" />,
  bellOff: <path d="M6 16V11a6 6 0 0 1 9.5-4.9M18 12v4l1.5 2H8M10 20a2 2 0 0 0 4 0M4 4l16 16" />,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  search: <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" />,
  send: <path d="M4 12 20 4l-4 16-4-7-8-1z" />,
  back: <path d="M15 5l-7 7 7 7" />,
  chat: <path d="M5 5h14v10H9l-4 4V5z" />,
};

export function GlyphIcon({ name }: { name: Glyph }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        {GLYPHS[name]}
      </g>
    </svg>
  );
}


// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { ReactNode } from "react";

type IconProps = { name: IconName; className?: string };

export type IconName =
  | "home"
  | "ask"
  | "list"
  | "events"
  | "inbox"
  | "notes"
  | "projects"
  | "badge"
  | "training"
  | "amounts"
  | "settings"
  | "publish"
  | "contribute"
  | "speak"
  | "approve"
  | "sendBack"
  | "reject"
  | "warning"
  | "shield"
  | "check"
  | "info"
  | "sun"
  | "moon"
  | "github"
  | "gitlab"
  | "huggingface"
  | "npm"
  | "pypi"
  | "dockerhub"
  | "other"
  | "community";

const PATHS: Record<IconName, ReactNode> = {
  home: <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" />,
  ask: <path d="M12 5v14M5 12h14" />,
  list: <path d="M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01" />,
  events: <path d="M7 4v3M17 4v3M4 9h16M6 6h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" />,
  inbox: <path d="M4 13h4l2 3h4l2-3h4v6H4zM4 13l2-8h12l2 8" />,
  notes: <path d="M7 4h8l4 4v12H7zM15 4v4h4M9 12h6M9 16h4" />,
  projects: <path d="M4 7h16v12H4zM8 7V5h8v2" />,
  badge: <path d="M12 3 14.5 8l5.5.8-4 3.9.9 5.5L12 15.8 7.1 18.2 8 12.7 4 8.8 9.5 8z" />,
  training: <path d="M4 6h16v10H4zM8 20h8M12 16v4" />,
  amounts: <path d="M12 3v18M16 7.5c0-1.7-1.8-3-4-3s-4 1.3-4 3 1.8 3 4 3 4 1.3 4 3-1.8 3-4 3-4-1.3-4-3" />,
  settings: <path d="M12 8.5A3.5 3.5 0 1 0 12 15.5 3.5 3.5 0 0 0 12 8.5zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M17.7 6.3l-1.4 1.4M7.7 16.3l-1.4 1.4" />,
  publish: <path d="M12 16V5M8 8l4-4 4 4M5 19h14" />,
  contribute: <path d="M8 7h11v10H8zM5 10v9h11" />,
  speak: <path d="M12 4a3 3 0 0 1 3 3v4a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v3" />,
  approve: <path d="M5 12.5 9.5 17 19 7" />,
  sendBack: <path d="M9 7 4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2" />,
  reject: <path d="M7 7l10 10M17 7 7 17" />,
  warning: <path d="M12 4 3 20h18L12 4zM12 10v5M12 17.5h.01" />,
  shield: <path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z" />,
  check: <path d="M5 12.5 9.5 17 19 7" />,
  info: <path d="M12 11v6M12 7.5h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />,
  sun: <path d="M12 8.2A3.8 3.8 0 1 0 12 15.8 3.8 3.8 0 0 0 12 8.2zM12 3.5v1.6M12 18.9v1.6M4.6 4.6l1.1 1.1M18.3 18.3l1.1 1.1M3.5 12h1.6M18.9 12h1.6M4.6 19.4l1.1-1.1M18.3 5.7l1.1-1.1" />,
  moon: <path d="M15.2 4.4A7.6 7.6 0 1 0 19.6 15 6.2 6.2 0 0 1 15.2 4.4z" />,
  github: <path d="M9 19c-4 1.2-4-2-5.5-2.5M15 21v-3.2a2.8 2.8 0 0 0-.8-2.2c2.6-.3 5.3-1.3 5.3-5.7A4.4 4.4 0 0 0 18.3 7a4.1 4.1 0 0 0-.1-3S17 3.6 15 5a11.4 11.4 0 0 0-6 0C7 3.6 5.8 4 5.8 4a4.1 4.1 0 0 0-.1 3A4.4 4.4 0 0 0 4.5 9.9c0 4.4 2.7 5.4 5.3 5.7a2.8 2.8 0 0 0-.8 2.2V21" />,
  gitlab: <path d="M12 20 4 12.5 6.2 5l2.3 6.2h7L17.8 5 20 12.5z" />,
  huggingface: <path d="M8 10a4 4 0 1 0 0 .1M16 10a4 4 0 1 0 0 .1M8.5 15c1.2 1.4 5.8 1.4 7 0M7 7.5 5.5 6M17 7.5 18.5 6" />,
  npm: <path d="M4 8h16v8H4zM8 8v8M12 11v5M12 11h3v3h-3" />,
  pypi: <path d="M8 4h6a3 3 0 0 1 3 3v3H11V8H8a2 2 0 0 0 0 4h1M16 20h-6a3 3 0 0 1-3-3v-3h6v2h3a2 2 0 0 0 0-4h-1" />,
  dockerhub: <path d="M4 13h3v3H4zM8 13h3v3H8zM12 13h3v3h-3zM8 9h3v3H8zM12 9h3v3h-3zM16 11h3v3h-3zM3 17c2 2 6 3 10 2 3-.7 5-2 6-3" />,
  other: <path d="M12 5v14M5 12h14" />,
  community: <path d="M4 6h11v7H8l-4 3V6zM12 15h4l4 3v-8h-3" />,
};

export function Icon({ name, className }: IconProps) {
  return (
    <svg className={className ? `icon ${className}` : "icon"} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {PATHS[name]}
      </g>
    </svg>
  );
}

export function navIcon(href: string): IconName {
  if (href === "/" ) return "home";
  if (href.startsWith("/applications/new")) return "ask";
  if (href.startsWith("/applications")) return "list";
  if (href.startsWith("/guide")) return "info";
  if (href.startsWith("/community")) return "community";
  if (href.startsWith("/events")) return "events";
  if (href.startsWith("/tickets")) return "inbox";
  if (href.startsWith("/contribution-notes")) return "notes";
  if (href.startsWith("/projects")) return "projects";
  if (href.startsWith("/qualifications")) return "badge";
  if (href.startsWith("/training")) return "training";
  if (href.startsWith("/amounts")) return "amounts";
  if (href.startsWith("/settings")) return "settings";
  if (href.startsWith("/blog")) return "publish";
  if (href.startsWith("/library")) return "training";
  if (href.startsWith("/licenses")) return "info";
  if (href.startsWith("/account")) return "badge";
  return "list";
}

export function platformIcon(platform: string): IconName {
  if (platform === "github" || platform === "gitlab" || platform === "huggingface" || platform === "npm" || platform === "pypi" || platform === "dockerhub") {
    return platform;
  }
  return "other";
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Nav({ roles }: { roles: string[] }) {
  const path = usePathname();
  const items: [string, string][] = [
    ["/", "ホーム"],
    ["/applications", "申請"],
    ["/projects", "プロジェクト"],
    ["/qualifications", "資格"],
    ["/contribution-notes", "届け出"],
    ["/tickets", "問い合わせ"],
    ["/events", "イベント"],
    ["/amounts", "金額"],
  ];
  if (roles.includes("ospo") || roles.includes("admin")) items.push(["/training", "研修"]);
  items.push(["/settings", "設定"]);
  return (
    <nav className="nav" aria-label="主要">
      {items.map(([href, label]) => {
        const active = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

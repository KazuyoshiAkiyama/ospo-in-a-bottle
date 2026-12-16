"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  ["/", "ホーム"],
  ["/applications", "申請"],
  ["/amounts", "金額"],
  ["/settings", "設定"],
] as const;

export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="主要">
      {ITEMS.map(([href, label]) => {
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

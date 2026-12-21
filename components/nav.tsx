"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useMessages } from "@/components/locale";

export function Nav({ roles }: { roles: string[] }) {
  const path = usePathname();
  const m = useMessages();
  const [open, setOpen] = useState(false);
  const items: [string, string][] = [
    ["/", m.navHome],
    ["/applications", m.navApplications],
    ["/projects", m.navProjects],
    ["/qualifications", m.navQualifications],
    ["/contribution-notes", m.navNotes],
    ["/tickets", m.navTickets],
    ["/events", m.navEvents],
    ["/amounts", m.navAmounts],
  ];
  if (roles.includes("ospo") || roles.includes("admin")) items.push(["/training", m.navTraining]);
  items.push(["/settings", m.navSettings]);
  const primary = items.slice(0, 4);
  const rest = items.slice(4);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  useEffect(() => {
    setOpen(false);
  }, [path]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <nav className="nav" aria-label={m.navMain}>
        {items.map(([href, label]) => (
          <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      <nav className="tabbar" aria-label={m.navMain}>
        {primary.map(([href, label]) => (
          <Link key={href} href={href} aria-current={active(href) ? "page" : undefined} onClick={() => setOpen(false)}>
            {label}
          </Link>
        ))}
        <button type="button" aria-expanded={open} aria-controls="more-sheet" onClick={() => setOpen((value) => !value)}>
          {m.navMore}
        </button>
      </nav>
      {open ? (
        <>
          <button className="sheet-backdrop" type="button" aria-label={m.close} onClick={() => setOpen(false)} />
          <div className="sheet" id="more-sheet">
            {rest.map(([href, label]) => (
              <Link key={href} href={href} aria-current={active(href) ? "page" : undefined} onClick={() => setOpen(false)}>
                {label}
              </Link>
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}

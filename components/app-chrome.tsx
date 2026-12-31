"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon, navIcon } from "@/components/icons";
import { useMessages } from "@/components/locale";
import type { NavGroup, NavItem } from "@/src/shared/navigation";

function current(pathname: string, search: string, href: string): boolean {
  const [path, query] = href.split("?");
  if (query) return pathname === path && new URLSearchParams(search).get("queue") === "review";
  if (path === "/") return pathname === "/";
  if (path === "/applications" && new URLSearchParams(search).get("queue") === "review") return false;
  return pathname === path || pathname.startsWith(`${path}/`);
}

function BadgeCount({ count }: { count?: number }) {
  if (!count) return null;
  return <span className="count">{count}</span>;
}

export function AppChrome({
  name,
  tagline,
  groups,
  tabs,
  top,
  viewingAs,
  children,
}: {
  name: string;
  tagline: string;
  groups: NavGroup[];
  tabs: NavItem[];
  top: ReactNode;
  viewingAs?: string;
  children: ReactNode;
}) {
  const path = usePathname();
  const search = useSearchParams();
  const query = search.toString();
  const m = useMessages();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [path, query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <div className="shell">
      <a className="skip" href="#main">
        {m.skip}
      </a>
      <aside className="sidebar">
        <Link className="brand" href="/">
          <img className="mark" src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/icon.svg`} alt="" width={32} height={32} />
          <span>
            <strong>{name}</strong>
            <small>{tagline}</small>
          </span>
        </Link>
        <nav className="side-nav" aria-label={m.navMain}>
          {groups.map((group) => (
            <div key={group.id} className="nav-group">
              {group.id === "core" ? null : <p className="nav-label">{group.label}</p>}
              {group.items.map((item) => (
                <Link key={item.href} href={item.href} aria-current={current(path, query, item.href) ? "page" : undefined}>
                  <Icon name={navIcon(item.href)} />
                  <span>{item.label}</span>
                  <BadgeCount count={item.badge} />
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <p className="side-foot">
          <Link href="/licenses">{m.navLicenses}</Link>
        </p>
      </aside>
      <header className="top">
        <button
          className="menu-btn"
          type="button"
          aria-expanded={open}
          aria-controls="nav-drawer"
          aria-label={open ? m.closeMenu : m.openMenu}
          onClick={() => setOpen((value) => !value)}
        >
          <span className="hamburger" />
        </button>
        <Link className="brand mobile-brand" href="/" aria-label={name}>
          <img className="mark" src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/icon.svg`} alt="" width={32} height={32} />
          <strong>{name}</strong>
        </Link>
        <div className="top-side">{top}</div>
      </header>
      {open ? (
        <>
          <button className="drawer-backdrop" type="button" aria-label={m.closeMenu} onClick={() => setOpen(false)} />
          <nav className="drawer" id="nav-drawer" aria-label={m.navMain}>
            {groups.map((group) => (
              <div key={group.id} className="nav-group">
                {group.id === "core" ? null : <p className="nav-label">{group.label}</p>}
                {group.items.map((item) => (
                  <Link key={item.href} href={item.href} aria-current={current(path, query, item.href) ? "page" : undefined}>
                    <Icon name={navIcon(item.href)} />
                    <span>{item.label}</span>
                    <BadgeCount count={item.badge} />
                  </Link>
                ))}
              </div>
            ))}
            <p className="side-foot">
              <Link href="/licenses">{m.navLicenses}</Link>
            </p>
          </nav>
        </>
      ) : null}
      <main id="main" className="main">
        {viewingAs ? <p className="viewing-as">{viewingAs}</p> : null}
        {children}
      </main>
      <nav className="tabbar" aria-label={m.navMain}>
        {tabs.map((item) => (
          <Link key={`${item.href}-${item.label}`} href={item.href} aria-current={current(path, query, item.href) ? "page" : undefined}>
            <Icon name={navIcon(item.href)} />
            <span>{item.label}</span>
            <BadgeCount count={item.badge} />
          </Link>
        ))}
      </nav>
    </div>
  );
}

// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export function ExportLinks({ links }: { links: { href: string; label: string }[] }) {
  return (
    <div className="form-actions">
      {links.map((link) => (
        <a key={link.href} className="btn" href={link.href}>
          {link.label}
        </a>
      ))}
    </div>
  );
}

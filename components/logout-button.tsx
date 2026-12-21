"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useMessages } from "@/components/locale";

export function LogoutButton() {
  const m = useMessages();
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }
  return (
    <button className="icon-btn" type="button" onClick={logout}>
      {m.logout}
    </button>
  );
}

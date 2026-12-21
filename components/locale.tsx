"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { createContext, useContext } from "react";
import type { Locale } from "@/src/shared/locale";
import { messages, type Messages } from "@/src/shared/messages";

const LocaleContext = createContext<Locale>("ja");

export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

export function useMessages(): Messages {
  return messages(useLocale());
}

export function roleLabelClient(role: string, m: Messages): string {
  if (role === "developer") return m.roleDeveloper;
  if (role === "manager") return m.roleManager;
  if (role === "ospo") return m.roleOspo;
  if (role === "legal") return m.roleLegal;
  if (role === "admin") return m.roleAdmin;
  return role;
}

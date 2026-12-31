// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { redirect } from "next/navigation";
import { LanguageSwitch } from "@/components/language-switch";
import { ThemeSwitch } from "@/components/theme-switch";
import { LoginPanel } from "@/components/login-panel";
import { sql } from "@/src/server/db";
import { getLocale } from "@/src/server/locale";
import { loadSite } from "@/src/server/site";
import { getOptionalActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { listRoleNames } from "@/src/server/roles";
import { resolveAuthMode } from "@/src/server/session";
import { listActiveUsers } from "@/src/server/users";
import { messages } from "@/src/shared/messages";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
  const actor = await getOptionalActor();
  if (actor) redirect("/");
  const m = messages(locale);
  const mode = resolveAuthMode();
  const query = await searchParams;
  if (mode === "cursor") {
    return (
      <div className="login-wrap">
        <section className="login-card">
          <div className="login-tools">
            <LanguageSwitch />
            <ThemeSwitch />
          </div>
          <h1>{loadSite().name[locale]}</h1>
          <p>{m.loginMissing}</p>
          <p><Link href="/licenses">{m.loginLicenses}</Link></p>
        </section>
      </div>
    );
  }
  if (mode === "oidc") {
    return (
      <div className="login-wrap">
        <section className="login-card stack">
          <div className="login-tools">
            <LanguageSwitch />
            <ThemeSwitch />
          </div>
          <h1>{loadSite().name[locale]}</h1>
          <p>{m.loginOidc}</p>
          {query.error ? <p className="error">{query.error === "denied" ? m.loginDenied : m.loginFailed}</p> : null}
          <a className="btn primary" href="/api/auth/oidc/start">
            {m.login}
          </a>
          <p><Link href="/licenses">{m.loginLicenses}</Link></p>
        </section>
      </div>
    );
  }
  const roleOrder = ["developer", "manager", "ospo", "legal", "admin"];
  const roleNames = await listRoleNames({ query: sql }, locale);
  const people = (await listActiveUsers())
    .map((user) => ({
      id: user.id,
      name: user.name,
      role: user.role,
      roleLabel: roleNames.get(user.id) ?? "",
      department: user.department,
    }))
    .sort((a, b) => roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role));
  return (
    <div className="login-wrap">
      <section className="login-card">
        <div className="login-tools">
          <LanguageSwitch />
          <ThemeSwitch />
        </div>
        <h1>{loadSite().name[locale]}</h1>
        <p className="lede">{m.demoLede}</p>
        <LoginPanel people={people} failed={query.error === "1"} />
        <p><Link href="/licenses">{m.loginLicenses}</Link></p>
      </section>
    </div>
  );
  });
}

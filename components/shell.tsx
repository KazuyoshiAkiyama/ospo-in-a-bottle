import Link from "next/link";
import { LanguageSwitch } from "@/components/language-switch";
import { LogoutButton } from "@/components/logout-button";
import { Nav } from "@/components/nav";
import { RoleSwitch } from "@/components/role-switch";
import { fiscalWindow } from "@/src/server/fiscal";
import { getLocale } from "@/src/server/locale";
import { getSettings } from "@/src/server/settings";
import { messages, roleLabel } from "@/src/shared/messages";
import type { Actor } from "@/src/server/types";
import { listActiveUsers } from "@/src/server/users";

const ROLE_ORDER = ["developer", "manager", "ospo", "legal", "admin"];

export async function Shell({ actor, children }: { actor: Actor; children: React.ReactNode }) {
  const settings = await getSettings();
  const locale = await getLocale();
  const m = messages(locale);
  const windowInfo = fiscalWindow(settings);
  const people =
    settings.demoMode && actor.authMode !== "oidc"
      ? (await listActiveUsers())
          .map((user) => ({ id: user.id, role: user.role, roleLabel: roleLabel(user.role, locale) }))
          .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role))
      : [];

  return (
    <div className="shell">
      <a className="skip" href="#main">
        {m.skip}
      </a>
      <header className="top">
        <Link className="brand" href="/">
          <span className="mark">OS</span>
          <span>
            <strong>OSPO in a Bottle</strong>
            <small>{m.tagline}</small>
          </span>
        </Link>
        <div className="top-side">
          <span className="year-chip">{m.fiscalYear(windowInfo.current)}</span>
          {settings.demoMode ? <span className="demo-badge">{m.demoMode}</span> : null}
          <LanguageSwitch />
          {people.length > 0 ? <RoleSwitch people={people} currentId={actor.id} /> : null}
          <div className="who">
            <b>{actor.name}</b>
            {actor.authMode !== "cursor" ? <LogoutButton /> : null}
          </div>
        </div>
      </header>
      {actor.stage === "preview" ? <p className="banner preview">{m.preview}</p> : null}
      <Nav roles={actor.roles} />
      <main id="main" className="main">
        {children}
      </main>
    </div>
  );
}

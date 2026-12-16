import Link from "next/link";
import { LogoutButton } from "@/components/logout-button";
import { Nav } from "@/components/nav";
import { RoleSwitch } from "@/components/role-switch";
import { fiscalWindow } from "@/src/server/fiscal";
import { getSettings } from "@/src/server/settings";
import type { Actor } from "@/src/server/types";
import { listActiveUsers } from "@/src/server/users";
import { fiscalYearLabel } from "@/src/shared/format";

const ROLE_ORDER = ["developer", "manager", "ospo", "legal", "admin"];

export async function Shell({ actor, children }: { actor: Actor; children: React.ReactNode }) {
  const settings = await getSettings();
  const windowInfo = fiscalWindow(settings);
  const people =
    settings.demoMode && actor.authMode !== "oidc"
      ? (await listActiveUsers())
          .map((user) => ({ id: user.id, role: user.role }))
          .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role))
      : [];

  return (
    <div className="shell">
      <a className="skip" href="#main">
        本文へ
      </a>
      <header className="top">
        <Link className="brand" href="/">
          <span className="seal">OS</span>
          <span>
            <strong>OSPO in a Bottle</strong>
            <span>オープンソース窓口</span>
          </span>
        </Link>
        <div className="top-side">
          <span className="year-chip">{fiscalYearLabel(windowInfo.current)}</span>
          {settings.demoMode ? <span className="demo-badge">デモモード</span> : null}
          {people.length > 0 ? <RoleSwitch people={people} currentId={actor.id} /> : null}
          <div className="who">
            <b>{actor.name}</b>
            {actor.authMode !== "cursor" ? <LogoutButton /> : null}
          </div>
        </div>
      </header>
      {actor.stage === "preview" ? <p className="banner preview">プレビューでは参照のみです。変更は公開された画面で行えます。</p> : null}
        <Nav roles={actor.roles} />
      <main id="main" className="main">
        {children}
      </main>
    </div>
  );
}

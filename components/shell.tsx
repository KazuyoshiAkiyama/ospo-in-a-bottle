// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Suspense } from "react";
import { AppChrome } from "@/components/app-chrome";
import { LanguageSwitch } from "@/components/language-switch";
import { ThemeSwitch } from "@/components/theme-switch";
import { LogoutButton } from "@/components/logout-button";
import { RoleSwitch } from "@/components/role-switch";
import { listApplications } from "@/src/server/applications";
import { fiscalWindow } from "@/src/server/fiscal";
import { communityUnreadCount } from "@/src/server/community";
import { getLocale } from "@/src/server/locale";
import { getSettings } from "@/src/server/settings";
import { loadSite } from "@/src/server/site";
import type { Locale } from "@/src/shared/locale";
import { messages, roleLabel } from "@/src/shared/messages";
import { loadModules, moduleEnabled } from "@/src/server/modules";
import { PersonName } from "@/components/person-name";
import { qualifiedUserIds } from "@/src/server/prereview";
import { mobileTabs, navigationFor, reviewsApplications, type NavCopy } from "@/src/shared/navigation";
import type { Actor } from "@/src/server/types";
import { DEMO_USERS, listActiveUsers } from "@/src/server/users";

const ROLE_ORDER = ["developer", "manager", "ospo", "legal", "admin"];

function copyFrom(m: ReturnType<typeof messages>, locale: Locale): NavCopy {
  return {
    home: m.navHome,
    guide: m.navGuide,
    ask: m.navAsk,
    requests: m.navRequests,
    catalog: m.navCatalog,
    eventsGroup: m.navEventsGroup,
    events: m.navEvents,
    inquiries: m.navTickets,
    notes: m.navNotes,
    administration: m.navAdministration,
    projects: m.navProjects,
    qualifications: m.navQualifications,
    training: m.navTraining,
    amounts: m.navAmounts,
    settings: m.navSettings,
    apply: m.navApply,
    toReview: m.navToReview,
    contentGroup: m.navContentGroup,
    blog: m.navBlog,
    library: m.navLibrary,
    community: m.navCommunity,
    more: m.navMore,
    locale,
  };
}

export async function Shell({ actor, children }: { actor: Actor; children: React.ReactNode }) {
  const locale = await getLocale();
  const m = messages(locale);
  let settings;
  let pending = 0;
  let people: { id: string; name: string; role: string; roleLabel: string }[] = [];
  try {
    settings = await getSettings();
    if (moduleEnabled("requests") && reviewsApplications(actor.capabilities)) pending = (await listApplications(actor, { review: true })).length;
    const demoIds = new Set(Object.values(DEMO_USERS).map((user) => user.id));
    people =
      actor.canSwitchDemo && settings.demoMode && actor.authMode !== "oidc"
        ? (await listActiveUsers())
            .filter((user) => demoIds.has(user.id) || user.id === actor.realUserId)
            .map((user) => ({ id: user.id, name: user.name, role: user.role, roleLabel: roleLabel(user.role, locale) }))
            .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role))
        : [];
  } catch (error) {
    console.error(error instanceof Error ? error.message : "shell failed");
    return <p>{m.errorTitle}</p>;
  }
  const site = loadSite();
  const windowInfo = fiscalWindow(settings);
  const copy = copyFrom(m, locale);
  const modules = loadModules();
  const groups = navigationFor(actor.capabilities, copy, pending, modules);
  const tabs = mobileTabs(actor.capabilities, copy, pending, modules);
  const unread = await communityUnreadCount(actor);
  for (const item of [...groups.flatMap((group) => group.items), ...tabs]) {
    if (item.href === "/community" && unread > 0) item.badge = unread;
  }

  return (
    <Suspense>
      <AppChrome
        name={site.name[locale]}
        tagline={site.tagline[locale]}
        groups={groups}
        tabs={tabs}
        viewingAs={people.length > 0 ? m.viewingAs(actor.name, people.find((person) => person.id === actor.id)?.roleLabel ?? "") : undefined}
        top={
          <>
            <span className="year-chip">{m.fiscalYear(windowInfo.current)}</span>
            {settings.demoMode ? <span className="demo-badge">{m.demoMode}</span> : null}
            <LanguageSwitch />
            <ThemeSwitch />
            {people.length > 0 ? <RoleSwitch people={people} currentId={actor.id} /> : null}
            <div className="who">
              <b>
                <PersonName name={actor.name} qualified={(await qualifiedUserIds()).has(actor.id)} locale={locale} />
              </b>
              <a href="/account">{m.navAccount}</a>
              <LogoutButton />
            </div>
          </>
        }
      >
        {children}
      </AppChrome>
    </Suspense>
  );
}

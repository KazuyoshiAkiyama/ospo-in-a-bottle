// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Suspense } from "react";
import { AppChrome } from "@/components/app-chrome";
import { LanguageSwitch } from "@/components/language-switch";
import { ThemeSwitch } from "@/components/theme-switch";
import { LogoutButton } from "@/components/logout-button";
import { RoleSwitch } from "@/components/role-switch";
import { listInbox } from "@/src/server/applications";
import { fiscalWindow } from "@/src/server/fiscal";
import { communityUnreadCount } from "@/src/server/community";
import { featureEnabled } from "@/src/server/features";
import { getLocale } from "@/src/server/locale";
import { getSettings } from "@/src/server/settings";
import { loadSite } from "@/src/server/site";
import { messages, roleLabel } from "@/src/shared/messages";
import { loadFeatureFlags } from "@/src/server/features";
import { mobileTabs, navigationFor, reviewCount, type NavCopy } from "@/src/shared/navigation";
import type { Actor } from "@/src/server/types";
import { DEMO_USERS, listActiveUsers } from "@/src/server/users";

const ROLE_ORDER = ["developer", "manager", "ospo", "legal", "admin"];

function copyFrom(m: ReturnType<typeof messages>): NavCopy {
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
    history: m.navHistory,
    toReview: m.navToReview,
    list: m.navList,
    contentGroup: m.navContentGroup,
    blog: m.navBlog,
    library: m.navLibrary,
    community: m.navCommunity,
  };
}

export async function Shell({ actor, children }: { actor: Actor; children: React.ReactNode }) {
  const locale = await getLocale();
  const m = messages(locale);
  let settings;
  let inbox;
  let people: { id: string; name: string; role: string; roleLabel: string }[] = [];
  try {
    settings = await getSettings();
    inbox = await listInbox(actor);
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
  const pending = reviewCount(inbox);
  const copy = copyFrom(m);
  const features = loadFeatureFlags();
  const groups = navigationFor(actor.capabilities, copy, pending, features);
  const tabs = mobileTabs(actor.capabilities, copy, pending, features);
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
        banner={actor.stage === "preview" ? <p className="banner preview">{m.preview}</p> : undefined}
        top={
          <>
            <span className="year-chip">{m.fiscalYear(windowInfo.current)}</span>
            {settings.demoMode ? <span className="demo-badge">{m.demoMode}</span> : null}
            <LanguageSwitch />
            <ThemeSwitch />
            {people.length > 0 ? <RoleSwitch people={people} currentId={actor.id} /> : null}
            <div className="who">
              <b>{actor.name}</b>
              <a href="/account">{m.navAccount}</a>
              {actor.authMode !== "cursor" ? <LogoutButton /> : null}
            </div>
          </>
        }
      >
        {children}
      </AppChrome>
    </Suspense>
  );
}

"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { AppChrome } from "@/components/app-chrome";
import { LocaleProvider } from "@/components/locale";
import { ThemeSwitch } from "@/components/theme-switch";
import type { Locale } from "@/src/shared/locale";
import { messages, roleLabel } from "@/src/shared/messages";
import { ALL_MODULES, externalManifests } from "@/modules/manifests";
import { mobileTabs, navigationFor, reviewCount, type NavCopy } from "@/src/shared/navigation";
import { PersonName } from "@/components/person-name";
import { demoQualified, inboxForActor, useDemo } from "./store";
import { demoCommunityUnread } from "./community";

function copyFrom(m: ReturnType<typeof messages>, locale: Locale): NavCopy {
  return {
    home: m.navHome,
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

const DEMO_MODULES = { ...ALL_MODULES, ...Object.fromEntries(externalManifests.map(({ id }) => [id, false])) };

export function DemoShell({ children }: { children: ReactNode }) {
  const { state, actor, locale, setLocale, setActorId, resetDemo, community } = useDemo();
  const m = messages(locale);
  const inbox = inboxForActor(state, actor);
  const pending = reviewCount(inbox);
  const copy = copyFrom(m, locale);
  const groups = navigationFor(actor.capabilities, copy, pending, DEMO_MODULES);
  const tabs = mobileTabs(actor.capabilities, copy, pending, DEMO_MODULES);
  const unread = demoCommunityUnread(community, actor);
  for (const item of [...groups.flatMap((group) => group.items), ...tabs]) {
    if (item.href === "/community" && unread > 0) item.badge = unread;
  }
  const docsHref = locale === "ja" ? "/ospo-in-a-bottle/ja/" : "/ospo-in-a-bottle/";

  return (
    <LocaleProvider locale={locale}>
      <Suspense>
        <AppChrome
          name="OSPO in a Bottle"
          tagline={m.tagline}
          groups={groups}
          tabs={tabs}
          viewingAs={m.viewingAs(actor.name, actor.roles.map((role) => roleLabel(role, locale)).join(" "))}
          top={
            <>
              <span className="year-chip">{m.fiscalYear(2026)}</span>
              <span className="demo-badge">{m.demoMode}</span>
              <a className="year-chip" href={docsHref}>
                {locale === "ja" ? "文書へ" : "Docs"}
              </a>
              <div className="lang" role="group" aria-label={m.language}>
                <button type="button" aria-pressed={locale === "ja"} onClick={() => setLocale("ja")}>
                  JA
                </button>
                <button type="button" aria-pressed={locale === "en"} onClick={() => setLocale("en")}>
                  EN
                </button>
              </div>
              <ThemeSwitch />
              <label className="role-select">
                <span className="sr-only">{m.roleSelect}</span>
                <select aria-label={m.roleSelect} value={actor.id} onChange={(e) => setActorId(e.target.value)}>
                  {state.users.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name} ({roleLabel(person.role, locale)})
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn"
                style={{ minHeight: 34, padding: "4px 10px", fontSize: "0.82rem" }}
                onClick={resetDemo}
              >
                {locale === "ja" ? "初期化" : "Reset"}
              </button>
              <div className="who">
                <b>
                  <PersonName name={actor.name} qualified={demoQualified(state).has(actor.id)} locale={locale} />
                </b>
                <Link href="/account">{m.navAccount}</Link>
              </div>
            </>
          }
        >
          {children}
        </AppChrome>
      </Suspense>
    </LocaleProvider>
  );
}

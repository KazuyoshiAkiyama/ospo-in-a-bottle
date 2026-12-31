// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { CAPABILITIES, isCapability, type Capability } from "./capabilities";
import { externalManifests, type ModuleFlags } from "../../modules/manifests";
import type { Locale } from "./locale";

export const REVIEW_STATUSES = ["manager_review", "ospo_review", "legal_review"] as const;

export type NavItem = {
  href: string;
  label: string;
  badge?: number;
};

export type NavGroup = {
  id: "core" | "catalog" | "events" | "content" | "more" | "admin";
  label: string;
  items: NavItem[];
};

export type NavCopy = {
  home: string;
  guide?: string;
  ask: string;
  requests: string;
  catalog: string;
  eventsGroup: string;
  events: string;
  inquiries: string;
  notes: string;
  administration: string;
  projects: string;
  qualifications: string;
  training: string;
  amounts: string;
  settings: string;
  apply: string;
  history: string;
  toReview: string;
  list: string;
  contentGroup: string;
  blog: string;
  library: string;
  community: string;
  more: string;
  locale: Locale;
};

type Held = ReadonlySet<Capability>;

export function reviewsApplications(held: Held): boolean {
  return CAPABILITIES.some((item) => item.area === "approval" && held.has(item.id));
}

export function opensSettings(held: Held): boolean {
  return CAPABILITIES.some((item) => item.area === "administration" && held.has(item.id));
}

function when(enabled: boolean, items: NavItem[]): NavItem[] {
  return enabled ? items : [];
}

function communityItems(held: Held, copy: NavCopy, modules: ModuleFlags): NavItem[] {
  return modules.community && held.has("community.read") ? [{ href: "/community", label: copy.community }] : [];
}

export function navigationFor(held: Held, copy: NavCopy, reviewCount: number, modules: ModuleFlags): NavGroup[] {
  const groups: NavGroup[] = [
    {
      id: "core",
      label: copy.home,
      items: [
        { href: "/", label: copy.home },
        ...(copy.guide ? [{ href: "/guide", label: copy.guide }] : []),
        ...when(modules.requests, [
          { href: "/applications/new", label: copy.ask },
          { href: "/applications", label: copy.requests, badge: reviewsApplications(held) && reviewCount > 0 ? reviewCount : undefined },
        ]),
        ...communityItems(held, copy, modules),
      ],
    },
    {
      id: "catalog",
      label: copy.catalog,
      items: when(modules.requests, [
        { href: "/projects", label: copy.projects },
        { href: "/qualifications", label: copy.qualifications },
        { href: "/training", label: copy.training },
      ]),
    },
    {
      id: "events",
      label: modules.events ? copy.eventsGroup : copy.inquiries,
      items: [
        ...when(modules.events, [{ href: "/events", label: copy.events }]),
        { href: "/tickets", label: copy.inquiries },
        ...when(modules.requests, [{ href: "/contribution-notes", label: copy.notes }]),
      ],
    },
  ];
  const contentItems: NavItem[] = [];
  if (modules.articles && held.has("blog.read")) contentItems.push({ href: "/blog", label: copy.blog });
  if (modules.articles && held.has("library.read")) contentItems.push({ href: "/library", label: copy.library });
  if (contentItems.length > 0) {
    groups.push({ id: "content", label: copy.contentGroup, items: contentItems });
  }
  groups.push({
    id: "more",
    label: copy.more,
    items: externalManifests
      .filter(({ id }) => modules[id])
      .flatMap(({ menu }) => menu.filter(({ needs }) => isCapability(needs) && held.has(needs)).map(({ href, label }) => ({ href, label: label[copy.locale] }))),
  });
  const adminItems: NavItem[] = [];
  if (modules.amounts && held.has("amounts.read")) adminItems.push({ href: "/amounts", label: copy.amounts });
  if (opensSettings(held)) adminItems.push({ href: "/settings", label: copy.settings });
  if (adminItems.length > 0) groups.push({ id: "admin", label: copy.administration, items: adminItems });
  return groups.filter((group) => group.items.length > 0);
}

export function mobileTabs(held: Held, copy: NavCopy, reviewCount: number, modules: ModuleFlags): NavItem[] {
  const community = communityItems(held, copy, modules);
  if (!modules.requests) {
    return [
      { href: "/", label: copy.home },
      ...(copy.guide ? [{ href: "/guide", label: copy.guide }] : []),
      ...community,
      { href: "/tickets", label: copy.inquiries },
    ];
  }
  if (reviewsApplications(held)) {
    return [
      ...community,
      { href: "/applications?queue=review", label: copy.toReview, badge: reviewCount > 0 ? reviewCount : undefined },
      { href: "/applications", label: copy.list },
      { href: "/", label: copy.home },
    ];
  }
  return [
    { href: "/", label: copy.home },
    ...community,
    { href: "/applications/new", label: copy.apply },
    { href: "/applications", label: copy.history },
  ];
}

export function nextReviewId(items: { id: string; status: string }[], currentId: string): string | null {
  return items.find((item) => item.id !== currentId && (REVIEW_STATUSES as readonly string[]).includes(item.status))?.id ?? null;
}

export function reviewCount(items: { status: string }[]): number {
  return items.filter((item) => (REVIEW_STATUSES as readonly string[]).includes(item.status)).length;
}

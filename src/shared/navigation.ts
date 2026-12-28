// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export const REVIEW_STATUSES = ["manager_review", "ospo_review", "legal_review"] as const;

export type NavItem = {
  href: string;
  label: string;
  badge?: number;
};

export type NavGroup = {
  id: "core" | "catalog" | "events" | "content" | "admin";
  label: string;
  items: NavItem[];
};

export type NavCopy = {
  home: string;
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
  contentGroup?: string;
  blog?: string;
  library?: string;
};

export function isApprover(roles: readonly string[]): boolean {
  return roles.some((role) => role === "manager" || role === "legal" || role === "ospo" || role === "admin");
}

export function isApplicant(roles: readonly string[]): boolean {
  return roles.includes("developer");
}

export function isStaff(roles: readonly string[]): boolean {
  return roles.includes("ospo") || roles.includes("admin");
}

export type ContentFeatures = { blog?: boolean; library?: boolean };

export function navigationFor(
  roles: readonly string[],
  copy: NavCopy,
  reviewCount = 0,
  features: ContentFeatures = {},
): NavGroup[] {
  const groups: NavGroup[] = [
    {
      id: "core",
      label: copy.home,
      items: [
        { href: "/", label: copy.home },
        { href: "/applications/new", label: copy.ask },
        { href: "/applications", label: copy.requests, badge: isApprover(roles) && reviewCount > 0 ? reviewCount : undefined },
      ],
    },
    {
      id: "catalog",
      label: copy.catalog,
      items: [
        { href: "/projects", label: copy.projects },
        { href: "/qualifications", label: copy.qualifications },
        { href: "/training", label: copy.training },
      ],
    },
    {
      id: "events",
      label: copy.eventsGroup,
      items: [
        { href: "/events", label: copy.events },
        { href: "/tickets", label: copy.inquiries },
        { href: "/contribution-notes", label: copy.notes },
      ],
    },
  ];
  const contentItems: NavItem[] = [];
  if (features.blog !== false && copy.blog) contentItems.push({ href: "/blog", label: copy.blog });
  if (features.library !== false && copy.library) contentItems.push({ href: "/library", label: copy.library });
  if (contentItems.length > 0) {
    groups.push({ id: "content", label: copy.contentGroup ?? "", items: contentItems });
  }
  const adminItems: NavItem[] = [];
  if (isStaff(roles)) adminItems.push({ href: "/amounts", label: copy.amounts });
  if (roles.includes("admin")) adminItems.push({ href: "/settings", label: copy.settings });
  if (adminItems.length > 0) groups.push({ id: "admin", label: copy.administration, items: adminItems });
  return groups;
}

export function mobileTabs(roles: readonly string[], copy: NavCopy, reviewCount = 0): NavItem[] {
  if (isApprover(roles) && !isApplicant(roles)) {
    return [
      { href: "/applications?queue=review", label: copy.toReview, badge: reviewCount > 0 ? reviewCount : undefined },
      { href: "/applications", label: copy.list },
      { href: "/", label: copy.home },
    ];
  }
  return [
    { href: "/", label: copy.home },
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

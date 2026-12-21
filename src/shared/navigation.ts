export const REVIEW_STATUSES = ["manager_review", "ospo_review", "legal_review"] as const;

export type NavItem = {
  href: string;
  label: string;
  badge?: number;
};

export type NavGroup = {
  id: "core" | "events" | "admin";
  label: string;
  items: NavItem[];
};

export type NavCopy = {
  home: string;
  ask: string;
  requests: string;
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

export function navigationFor(roles: readonly string[], copy: NavCopy, reviewCount = 0): NavGroup[] {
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
  ];
  if (roles.some((role) => role === "developer" || role === "ospo" || role === "admin")) {
    groups.push({
      id: "events",
      label: copy.eventsGroup,
      items: [
        { href: "/events", label: copy.events },
        { href: "/tickets", label: copy.inquiries },
        { href: "/contribution-notes", label: copy.notes },
      ],
    });
  }
  if (isStaff(roles)) {
    const items: NavItem[] = [
      { href: "/projects", label: copy.projects },
      { href: "/qualifications", label: copy.qualifications },
      { href: "/training", label: copy.training },
      { href: "/amounts", label: copy.amounts },
    ];
    if (roles.includes("admin")) items.push({ href: "/settings", label: copy.settings });
    groups.push({ id: "admin", label: copy.administration, items });
  }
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

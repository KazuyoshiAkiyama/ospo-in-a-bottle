// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
/** Pure helpers shared by the server, the app UI and the static demo. */

export type EventFormat = "online" | "onsite" | "hybrid" | "";

export type MyEventState =
  | "none"
  | "draft"
  | "applied"
  | "returned"
  | "approved"
  | "speaking"
  | "rejected";

export type CfpResult = "preparing" | "submitted" | "accepted" | "declined";

export const CFP_RESULTS: CfpResult[] = ["preparing", "submitted", "accepted", "declined"];

export const CFP_CHECKS = ["confidentiality", "employer", "license", "bio", "reviewed"] as const;
export type CfpCheck = (typeof CFP_CHECKS)[number];

export type CfpLimits = { title: number; abstract: number; bio: number };

export const DEFAULT_CFP_LIMITS: CfpLimits = { title: 80, abstract: 1500, bio: 600 };

export function normalizeFormat(value: unknown, location = ""): EventFormat {
  const text = String(value ?? "").trim().toLowerCase();
  if (text === "online" || text === "onsite" || text === "hybrid") return text;
  const place = location.trim().toLowerCase();
  if (!place) return "";
  if (/online|オンライン|virtual|remote/.test(place)) return /\+|\/|hybrid|ハイブリッド|会場/.test(place) ? "hybrid" : "online";
  return "onsite";
}

export function parseLimits(value: unknown): CfpLimits {
  let raw: Record<string, unknown> = {};
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value) as Record<string, unknown>;
    } catch {
      raw = {};
    }
  } else if (value && typeof value === "object") {
    raw = value as Record<string, unknown>;
  }
  const pick = (key: keyof CfpLimits) => {
    const n = Number(raw[key]);
    return Number.isInteger(n) && n > 0 && n <= 20000 ? n : DEFAULT_CFP_LIMITS[key];
  };
  return { title: pick("title"), abstract: pick("abstract"), bio: pick("bio") };
}

export function daysBetween(from: string, to: string): number {
  const a = Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1, Number(from.slice(8, 10)));
  const b = Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 1, Number(to.slice(8, 10)));
  return Math.round((b - a) / 86_400_000);
}

export function isPastEvent(event: { startsOn: string; endsOn?: string }, today: string): boolean {
  const last = event.endsOn || event.startsOn;
  return Boolean(last) && last < today;
}

export function cfpIsOpen(event: { cfpDeadline: string; status: string }, today: string): boolean {
  return event.status === "published" && Boolean(event.cfpDeadline) && event.cfpDeadline >= today;
}

const DONE = new Set(["approved", "completed"]);
const OPEN = new Set(["manager_review", "ospo_review", "legal_review"]);

/** Summarize the viewer's own requests for one event into a single status. */
export function myEventState(apps: { type: string; status: string }[]): MyEventState {
  const talk = apps.filter((app) => app.type === "event_talk");
  const attend = apps.filter((app) => app.type === "event_attendance");
  if (talk.some((app) => DONE.has(app.status))) return "speaking";
  if (attend.some((app) => DONE.has(app.status))) return "approved";
  const all = [...talk, ...attend];
  if (all.some((app) => app.status === "returned")) return "returned";
  if (all.some((app) => OPEN.has(app.status))) return "applied";
  if (all.some((app) => app.status === "draft")) return "draft";
  if (all.length > 0 && all.every((app) => app.status === "rejected")) return "rejected";
  return "none";
}

export function countChars(text: string): number {
  return Array.from(text ?? "").length;
}

export function formatGlyph(format: string): "online" | "hybrid" | "pin" {
  if (format === "online") return "online";
  if (format === "hybrid") return "hybrid";
  return "pin";
}

"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { demoJudgment, demoPolicy, isProvisional, repositoryUrls, withPermit } from "./notice";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import defaultRoles from "@/src/generated/default-roles.json";
import { defaultCapabilities, permissionOrigins, type Capability, type HeldPermission, type RoleDefaults } from "@/src/shared/capabilities";
import type { DecisionAction, WorkflowAction } from "@/src/shared/workflow-actions";
import type { Locale } from "@/src/shared/locale";
import { isEventType } from "@/src/shared/app-types";
import { TICKET_ROOMS, type TicketRoom } from "@/src/shared/ticket-rooms";
import { agreementPolicy } from "@/src/shared/notice";
import {
  createInitialDemoState,
  INITIAL_DEMO_USERS,
  SEED_APPLICATION_IDS,
  SEED_CFP_IDS,
  SEED_EVENT_IDS,
  SEED_TICKET_IDS,
  type DemoAmount,
  type DemoCfpDraft,
  type DemoApplication,
  type DemoEvent,
  type DemoNote,
  type DemoProject,
  type DemoQualification,
  type DemoSettings,
  type DemoState,
  type DemoTicket,
  type DemoValue,
  type DemoUser,
} from "./seed";
import { demoTrained } from "./training";

import { createInitialCommunity, type DemoCommunityState } from "./community";

const STORAGE_KEY = "ospo_static_demo_v1";
const ACTOR_KEY = "ospo_static_demo_actor";
const LANG_KEY = "ospo_demo_lang";

export function appHref(id: string): string {
  return (SEED_APPLICATION_IDS as readonly string[]).includes(id)
    ? "/applications/" + id
    : "/applications/view?id=" + encodeURIComponent(id);
}

export function eventHref(id: string): string {
  return (SEED_EVENT_IDS as readonly string[]).includes(id)
    ? "/events/" + id
    : "/events/view?id=" + encodeURIComponent(id);
}

export function cfpHref(id: string): string {
  return (SEED_CFP_IDS as readonly string[]).includes(id)
    ? "/cfp/" + id
    : "/cfp/view?id=" + encodeURIComponent(id);
}

export function ticketHref(id: string): string {
  return (SEED_TICKET_IDS as readonly string[]).includes(id)
    ? "/tickets/" + id
    : "/tickets/view?id=" + encodeURIComponent(id);
}

export const DEMO_ROLES = defaultRoles as RoleDefaults;

export function demoPermissions(user: DemoUser): HeldPermission[] {
  const roles = DEMO_ROLES.roles.filter((role) => (user.roles as string[]).includes(role.id));
  return permissionOrigins(DEMO_ROLES.baseline, roles, []);
}

export type DemoActor = DemoUser & { capabilities: ReadonlySet<Capability> };

export function inboxForActor(state: DemoState, actor: DemoActor): DemoApplication[] {
  return state.applications.filter(
    (item) => canDecide(actor, item) || (item.applicantId === actor.id && (item.status === "draft" || item.status === "returned")),
  );
}

export function visibleTo(actor: DemoActor, state: DemoState): Pick<DemoState, "applications" | "tickets" | "notes" | "qualifications"> {
  const held = actor.capabilities;
  const seesApplications = held.has("application.read.all") || held.has("application.read.team");
  const seesQualifications = held.has("qualification.review.ospo") || held.has("qualification.review.manager");
  return {
    applications: state.applications.filter((item) => seesApplications || item.applicantId === actor.id || canDecide(actor, item)),
    tickets: state.tickets.filter((item) => held.has("ticket.manage") || item.requesterId === actor.id || item.recipients?.some((person) => person.id === actor.id) || (held.has("ticket.discuss.legal") && item.messages?.some((message) => message.room === "with_legal"))),
    notes: state.notes.filter((item) => held.has("note.manage") || item.authorName === actor.name),
    qualifications: state.qualifications.filter((item) => seesQualifications || item.userId === actor.id),
  };
}

export function demoRooms(actor: DemoActor, ticket: DemoTicket): TicketRoom[] {
  if (actor.id === ticket.requesterId) return [];
  const administrates = actor.capabilities.has("roles.manage");
  const open: Record<TicketRoom, boolean> = {
    recipients: actor.capabilities.has("ticket.manage") || Boolean(ticket.recipients?.some((person) => person.id === actor.id)),
    with_legal: !administrates && actor.capabilities.has("ticket.discuss.legal"),
    ospo_only: !administrates && actor.capabilities.has("ticket.discuss.ospo"),
  };
  return TICKET_ROOMS.filter((room) => open[room]);
}

export function demoQualified(state: DemoState): ReadonlySet<string> {
  return new Set(state.qualifications.filter((item) => item.effectiveStatus === "qualified").map((item) => item.userId));
}

function submitted(state: DemoState, actor: DemoActor, app: DemoApplication): DemoApplication {
  const judgment = demoJudgment(state, actor, app, app.data);
  const policy = agreementPolicy(app.type, app.policy, app.data);
  if (judgment.allowed) return { ...app, status: "completed", policy: { ...policy, notice: "filed" }, conditions: judgment.conditions };
  return { ...app, policy, status: app.policy.managerRequired ? "manager_review" : "ospo_review" };
}

export function transitioned(state: DemoState, actor: DemoActor, item: DemoApplication, action: Parameters<DemoContextValue["transitionApplication"]>[1], comment: string | undefined, now: string): DemoApplication {
  let status = item.status;
  const accepted = isEventType(item.type) ? "approved" : "completed";
  let policy = item.policy;
  let conditions = item.conditions;
  let sentBackUrls = item.sentBackUrls;
  if (action === "to_legal") {
    status = "legal_review";
    policy = { ...policy, legalRequired: true };
  } else if (action === "report") {
    status = "completed";
  } else if (action === "submit") {
    ({ status, policy, conditions } = submitted(state, actor, item));
  } else if (action === "send_back") {
    status = "returned";
    policy = { ...policy, notice: undefined };
    conditions = undefined;
    sentBackUrls = [...(item.sentBackUrls ?? []), ...repositoryUrls(item)];
  } else if (action === "reject") {
    status = "rejected";
  } else if (action === "approve") {
    if (item.status === "manager_review") status = "ospo_review";
    else if (item.status === "ospo_review") status = item.policy.legalRequired ? "legal_review" : accepted;
    else if (item.status === "legal_review") status = accepted;
  }
  return {
    ...item,
    status,
    policy,
    conditions,
    sentBackUrls,
    updatedAt: now,
    history: [...item.history, { at: now, actorName: actor.name, action, comment: comment?.trim() || undefined }],
  };
}

export function decisionsFor(state: DemoState, actor: DemoActor, app: DemoApplication): DecisionAction[] {
  const event = isEventType(app.type);
  const last = app.status === "legal_review" || (app.status === "ospo_review" && !app.policy.legalRequired);
  if (canDecide(actor, app) && last && isProvisional(state, app)) return ["send_back", "reject"];
  if (canDecide(actor, app)) return ["approve", ...(event && app.status === "ospo_review" ? (["to_legal"] as const) : []), "send_back", "reject"];
  const reports = (app.applicantId === actor.id && actor.capabilities.has("application.report")) || actor.capabilities.has("application.transition.on_behalf");
  if (app.type === "blanket_contribution" && app.status === "completed" && actor.capabilities.has("application.approve.ospo")) return ["send_back"];
  if (app.policy.notice && app.status === "completed" && actor.capabilities.has("note.manage") && app.applicantId !== actor.id) return ["send_back"];
  return event && app.status === "approved" && reports ? ["report"] : [];
}

export function canDecide(actor: DemoActor, app: DemoApplication): boolean {
  if (app.status === "manager_review") return actor.capabilities.has("application.approve.manager");
  if (app.status === "ospo_review") return actor.capabilities.has("application.approve.ospo");
  if (app.status === "legal_review") return actor.capabilities.has("application.approve.legal");
  return false;
}

type DemoContextValue = {
  state: DemoState;
  actor: DemoActor;
  locale: Locale;
  setLocale: (next: Locale) => void;
  setActorId: (id: string) => void;
  resetDemo: () => void;
  createApplication: (input: {
    type: DemoApplication["type"];
    title: string;
    fiscalYear: number;
    submit: boolean;
    data: Record<string, DemoValue>;
    eventId?: string;
  }) => string;
  transitionApplication: (id: string, action: WorkflowAction, comment?: string) => void;
  updateNote: (id: string, status: DemoNote["status"]) => void;
  createProject: (input: { name: string; repoUrl: string; tier: DemoProject["tier"]; conditions: string }) => void;
  refreshInsight: (id: string) => void;
  applyQualification: (input: { platforms: string[]; scopes: string[] }) => void;
  decideQualification: (id: string, status: DemoQualification["effectiveStatus"]) => void;
  updateTraining: (change: (state: DemoState) => DemoState) => void;
  createEvent: (input: { title: string; startsOn: string; location: string; url: string; description: string; publish: boolean }) => string;
  publishEvent: (id: string) => void;
  createTicket: (input: { title: string; category: string; body: string }) => string;
  updateTicket: (id: string, status: DemoTicket["status"], reply: string) => void;
  changeTicket: (id: string, change: (ticket: DemoTicket) => DemoTicket) => void;
  changeApplication: (id: string, change: (app: DemoApplication) => DemoApplication) => void;
  createAmount: (input: Omit<DemoAmount, "id">) => void;
  updateSettings: (patch: Partial<DemoSettings>) => void;
  updateApplicationData: (id: string, patch: Record<string, DemoValue>) => void;
  updateEventCatalog: (id: string, patch: Partial<DemoEvent>) => void;
  saveCfpDraft: (eventId: string, patch: Partial<DemoCfpDraft>, bioAsDefault?: boolean) => string;
  shareCfpDraft: (id: string, userId: string, remove: boolean) => void;
  commentCfpDraft: (id: string, body: string) => void;
  linkCfpApplication: (id: string, applicationId: string) => void;
  createEventApplication: (input: {
    eventId: string;
    type: "event_attendance" | "event_talk";
    data: Record<string, DemoValue>;
  }) => string;
  community: DemoCommunityState;
  updateCommunity: (fn: (community: DemoCommunityState) => DemoCommunityState) => void;
};

const DemoContext = createContext<DemoContextValue | null>(null);

export function restoreDemoState(saved: string, viewer: string | null): DemoState | null {
  const parsed = JSON.parse(saved) as DemoState | null;
  if (!parsed || !Array.isArray(parsed.applications) || !Array.isArray(parsed.users)) return null;
  return { ...createInitialDemoState(), ...parsed, actorId: viewer ?? INITIAL_DEMO_USERS[0].id };
}

export function DemoProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(() => createInitialDemoState());
  const [locale, setLocaleState] = useState<Locale>("en");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const restored = restoreDemoState(saved, sessionStorage.getItem(ACTOR_KEY));
        if (restored) setState(restored);
      }
      const params = new URLSearchParams(window.location.search);
      const qLang = params.get("lang");
      if (qLang === "ja" || qLang === "en") {
        setLocaleState(qLang);
        localStorage.setItem(LANG_KEY, qLang);
        document.documentElement.lang = qLang;
      } else {
        const storedLang = localStorage.getItem(LANG_KEY);
        const resolved: Locale = storedLang === "ja" ? "ja" : "en";
        setLocaleState(resolved);
        document.documentElement.lang = resolved;
      }
    } catch {
      /* storage unavailable */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      sessionStorage.setItem(ACTOR_KEY, state.actorId);
    } catch {
      /* storage unavailable */
    }
  }, [state, hydrated]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    document.documentElement.lang = next;
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const actor = useMemo(() => {
    const user = state.users.find((u) => u.id === state.actorId) ?? state.users[0];
    return { ...user, capabilities: defaultCapabilities(DEMO_ROLES, user.roles) };
  }, [state.users, state.actorId]);

  const community = useMemo(() => state.community ?? createInitialCommunity(), [state.community]);

  const updateCommunity = useCallback((fn: (community: DemoCommunityState) => DemoCommunityState) => {
    setState((prev) => ({ ...prev, community: fn(prev.community ?? createInitialCommunity()) }));
  }, []);

  const setActorId = useCallback((id: string) => {
    setState((prev) => (prev.users.some((u) => u.id === id) ? { ...prev, actorId: id } : prev));
  }, []);

  const resetDemo = useCallback(() => {
    const fresh = createInitialDemoState();
    setState(fresh);
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem("ospo_static_demo_content_v1");
    } catch {
      /* storage unavailable */
    }
  }, []);

  const createApplication = useCallback<DemoContextValue["createApplication"]>(
    (input) => {
      const id = "app-" + Date.now();
      const now = new Date().toISOString();
      const next: DemoApplication = {
        id,
        type: input.type,
        status: "draft",
        fiscalYear: input.fiscalYear,
        title: input.title,
        applicantId: actor.id,
        applicantName: actor.name,
        managerName: "Sho Suzuki",
        updatedAt: now,
        policy: demoPolicy(state, input.type),
        data: input.data,
        eventId: input.eventId,
        history: [
          { at: now, actorName: actor.name, action: "create" },
          ...(input.submit ? [{ at: now, actorName: actor.name, action: "submit" }] : []),
        ],
      };
      setState((prev) => ({ ...prev, applications: [input.submit ? submitted(prev, actor, next) : next, ...prev.applications] }));
      return id;
    },
    [actor, state],
  );

  const transitionApplication = useCallback<DemoContextValue["transitionApplication"]>(
    (id, action, comment) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const source = prev.applications.find((item) => item.id === id);
        if (!source) return prev;
        const next = transitioned(prev, actor, source, action, comment, now);
        return withPermit({ ...prev, applications: prev.applications.map((item) => (item.id === id ? next : item)) }, next);
      });
    },
    [actor],
  );

  const updateNote = useCallback<DemoContextValue["updateNote"]>((id, status) => {
    setState((prev) => ({ ...prev, notes: prev.notes.map((note) => (note.id === id ? { ...note, status } : note)) }));
  }, []);

  const createProject = useCallback<DemoContextValue["createProject"]>((input) => {
    const next: DemoProject = {
      id: "proj-" + Date.now(),
      name: input.name,
      repoUrl: input.repoUrl,
      tier: input.tier,
      effectiveStatus: !actor.capabilities.has("project.manage") ? "candidate" : input.tier === "prohibited" ? "excluded" : "approved",
      expiresOn: input.tier === "prohibited" ? null : "2027-03-31",
      conditions: input.conditions,
      prohibitionReason: input.tier === "prohibited" ? input.conditions : "",
      rereviewReason: "",
      license: "Apache-2.0",
      scorecard: "7.8 / 10",
      lastActivityDays: 2,
      vulnerabilities: 0,
      warnings: [],
    };
    setState((prev) => ({ ...prev, projects: [next, ...prev.projects] }));
  }, [actor.capabilities]);

  const refreshInsight = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => (p.id === id ? { ...p, lastActivityDays: 0 } : p)),
    }));
  }, []);

  const applyQualification = useCallback<DemoContextValue["applyQualification"]>(
    (input) => {
      const next: DemoQualification = {
        id: "qual-" + Date.now(),
        userId: actor.id,
        developerName: actor.name,
        effectiveStatus: "pending",
        trainingState: demoTrained(state, actor.id) ? "satisfied" : "missing",
        platforms: input.platforms,
        scopes: input.scopes,
        expiresOn: null,
      };
      setState((prev) => ({ ...prev, qualifications: [next, ...prev.qualifications] }));
    },
    [actor.id, actor.name, state],
  );

  const decideQualification = useCallback((id: string, status: DemoQualification["effectiveStatus"]) => {
    setState((prev) => ({
      ...prev,
      qualifications: prev.qualifications.map((q) =>
        q.id === id ? { ...q, effectiveStatus: status, expiresOn: status === "qualified" ? "2027-03-31" : null } : q,
      ),
    }));
  }, []);


  const createEvent = useCallback<DemoContextValue["createEvent"]>((input) => {
    const id = "evt-" + Date.now();
    const next: DemoEvent = {
      id,
      title: input.title,
      status: input.publish ? "published" : "recommended",
      fiscalYear: 2026,
      startsOn: input.startsOn,
      location: input.location,
      url: input.url,
      description: input.description,
    };
    setState((prev) => ({ ...prev, events: [next, ...prev.events] }));
    return id;
  }, []);

  const publishEvent = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      events: prev.events.map((e) => (e.id === id ? { ...e, status: "published" } : e)),
    }));
  }, []);

  const createTicket = useCallback<DemoContextValue["createTicket"]>(
    (input) => {
      const id = "tkt-" + Date.now();
      const next: DemoTicket = {
        id,
        title: input.title,
        category: input.category,
        status: "new",
        requesterId: actor.id,
        requesterName: actor.name,
        body: input.body,
        reply: "",
        updatedAt: new Date().toISOString(),
      };
      setState((prev) => ({ ...prev, tickets: [next, ...prev.tickets] }));
      return id;
    },
    [actor.id, actor.name],
  );

  const updateTicket = useCallback((id: string, status: DemoTicket["status"], reply: string) => {
    setState((prev) => ({
      ...prev,
      tickets: prev.tickets.map((t) =>
        t.id === id ? { ...t, status, reply, updatedAt: new Date().toISOString() } : t,
      ),
    }));
  }, []);

  const changeTicket = useCallback<DemoContextValue["changeTicket"]>((id, change) => {
    setState((prev) => ({ ...prev, tickets: prev.tickets.map((ticket) => (ticket.id === id ? { ...change(ticket), updatedAt: new Date().toISOString() } : ticket)) }));
  }, []);

  const changeApplication = useCallback<DemoContextValue["changeApplication"]>((id, change) => {
    setState((prev) => ({ ...prev, applications: prev.applications.map((app) => (app.id === id ? change(app) : app)) }));
  }, []);

  const createAmount = useCallback<DemoContextValue["createAmount"]>((input) => {
    const next: DemoAmount = { ...input, id: "amt-" + Date.now() };
    setState((prev) => ({ ...prev, amounts: [next, ...prev.amounts] }));
  }, []);

  const updateSettings = useCallback<DemoContextValue["updateSettings"]>((patch) => {
    setState((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
  }, []);

  const updateApplicationData = useCallback<DemoContextValue["updateApplicationData"]>((id, patch) => {
    setState((prev) => ({
      ...prev,
      applications: prev.applications.map((item) =>
        item.id === id && item.applicantId === actor.id && (item.status === "draft" || item.status === "returned")
          ? { ...item, data: { ...item.data, ...patch }, updatedAt: new Date().toISOString() }
          : item,
      ),
    }));
  }, [actor.id]);

  const updateEventCatalog = useCallback<DemoContextValue["updateEventCatalog"]>((id, patch) => {
    setState((prev) => ({ ...prev, events: prev.events.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
  }, []);

  const createEventApplication = useCallback<DemoContextValue["createEventApplication"]>(
    (input) => {
      const open = state.applications.find(
        (item) => item.eventId === input.eventId && item.type === input.type && item.applicantId === actor.id && item.status !== "rejected",
      );
      if (open) return open.id;
      const event = state.events.find((e) => e.id === input.eventId);
      const id = "app-" + Date.now();
      const now = new Date().toISOString();
      const next: DemoApplication = {
        id,
        type: input.type,
        status: "draft",
        fiscalYear: event?.fiscalYear ?? 2026,
        title: event?.title ?? "Event",
        applicantId: actor.id,
        applicantName: actor.name,
        managerName: "Sho Suzuki",
        updatedAt: now,
        policy: { managerRequired: state.settings.managerApproval, legalRequired: false },
        data: {
          eventName: event?.title ?? "",
          eventUrl: event?.url ?? "",
          startsOn: event?.startsOn ?? "",
          ...input.data,
        },
        history: [{ at: now, actorName: actor.name, action: "create" }],
        eventId: input.eventId,
      };
      setState((prev) => ({ ...prev, applications: [next, ...prev.applications] }));
      return id;
    },
    [actor, state.applications, state.events, state.settings.managerApproval],
  );

  const saveCfpDraft = useCallback<DemoContextValue["saveCfpDraft"]>(
    (eventId, patch, bioAsDefault) => {
      const existing = (state.cfpDrafts ?? []).find((d) => d.eventId === eventId && d.userId === actor.id);
      const id = existing?.id ?? "cfp-" + Date.now();
      const now = new Date().toISOString();
      setState((prev) => {
        const list = prev.cfpDrafts ?? [];
        const found = list.find((d) => d.id === id);
        const base: DemoCfpDraft = found ?? {
          id,
          eventId,
          userId: actor.id,
          ownerName: actor.name,
          title: "",
          abstract: "",
          audience: "",
          takeaways: "",
          outline: "",
          bio: prev.speakerBios?.[actor.id] ?? "",
          talkLength: "",
          talkFormat: "",
          checklist: {},
          result: "preparing",
          applicationId: null,
          sharedWith: [],
          comments: [],
          updatedAt: now,
        };
        const next = { ...base, ...patch, id, eventId, userId: actor.id, updatedAt: now };
        const bios = { ...(prev.speakerBios ?? {}) };
        if (bioAsDefault) bios[actor.id] = next.bio;
        return { ...prev, cfpDrafts: found ? list.map((d) => (d.id === id ? next : d)) : [next, ...list], speakerBios: bios };
      });
      return id;
    },
    [actor, state.cfpDrafts],
  );

  const shareCfpDraft = useCallback<DemoContextValue["shareCfpDraft"]>((id, userId, remove) => {
    setState((prev) => ({
      ...prev,
      cfpDrafts: (prev.cfpDrafts ?? []).map((d) =>
        d.id === id ? { ...d, sharedWith: remove ? d.sharedWith.filter((u) => u !== userId) : [...new Set([...d.sharedWith, userId])] } : d,
      ),
    }));
  }, []);

  const commentCfpDraft = useCallback<DemoContextValue["commentCfpDraft"]>(
    (id, body) => {
      const text = body.trim();
      if (!text) return;
      setState((prev) => ({
        ...prev,
        cfpDrafts: (prev.cfpDrafts ?? []).map((d) =>
          d.id === id
            ? { ...d, comments: [...d.comments, { id: "cfpc-" + Date.now(), authorId: actor.id, authorName: actor.name, body: text, at: new Date().toISOString() }] }
            : d,
        ),
      }));
    },
    [actor.id, actor.name],
  );

  const linkCfpApplication = useCallback<DemoContextValue["linkCfpApplication"]>((id, applicationId) => {
    setState((prev) => ({
      ...prev,
      cfpDrafts: (prev.cfpDrafts ?? []).map((d) => (d.id === id ? { ...d, applicationId } : d)),
    }));
  }, []);

  const value = useMemo<DemoContextValue>(
    () => ({
      state,
      actor,
      locale,
      setLocale,
      setActorId,
      resetDemo,
      createApplication,
      transitionApplication,
      updateNote,
      createProject,
      refreshInsight,
      applyQualification,
      decideQualification,
      updateTraining: setState,
      createEvent,
      publishEvent,
      createTicket,
      updateTicket,
      changeTicket,
      changeApplication,
      createAmount,
      updateSettings,
      updateApplicationData,
      updateEventCatalog,
      saveCfpDraft,
      shareCfpDraft,
      commentCfpDraft,
      linkCfpApplication,
      createEventApplication,
      community,
      updateCommunity,
    }),
    [
      state,
      actor,
      locale,
      setLocale,
      setActorId,
      resetDemo,
      createApplication,
      transitionApplication,
      updateNote,
      createProject,
      refreshInsight,
      applyQualification,
      decideQualification,
      createEvent,
      publishEvent,
      createTicket,
      updateTicket,
      changeTicket,
      changeApplication,
      createAmount,
      updateSettings,
      updateApplicationData,
      updateEventCatalog,
      saveCfpDraft,
      shareCfpDraft,
      commentCfpDraft,
      linkCfpApplication,
      createEventApplication,
      community,
      updateCommunity,
    ],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoContextValue {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error("useDemo must be used within DemoProvider");
  return ctx;
}

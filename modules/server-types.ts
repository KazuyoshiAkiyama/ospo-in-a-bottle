// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { ReactNode } from "react";
import type { McpToolDefinition } from "@/src/server/mcp/registry";
import type { Actor } from "@/src/server/types";
import type { Capability } from "@/src/shared/capabilities";
import type { Locale } from "@/src/shared/locale";

type Params = Record<string, string>;
export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type PublicPageProps = { locale: Locale; params: Params; searchParams: Record<string, string | string[] | undefined> };
export type PageProps = PublicPageProps & { actor: Actor };
export type HomeCardProps = { actor: Actor; locale: Locale };
export type HomeCard = {
  title: string;
  /** Shown while there are no items. */
  empty: string;
  items: { title: string; text: string; href: string }[];
  /** The page with the full list. */
  href: string;
  action?: { label: string; href: string };
};
export type ApiContext = { actor: Actor; params: Params };

export type ModuleRoutes = {
  /** The dispatcher sends people who are not signed in to the login page. */
  pages: Record<string, (props: PageProps) => Promise<ReactNode>>;
  /** The dispatcher refuses requests without a session, and changes from another site. */
  api: Record<string, Partial<Record<Method, (request: Request, context: ApiContext) => Promise<Response>>>>;
  /** Anyone can open these without signing in. */
  publicPages?: Record<string, (props: PublicPageProps) => Promise<ReactNode>>;
  /** Also called for requests from other sites, so do not trust cookies here. */
  publicApi?: Record<string, Partial<Record<Method, (request: Request) => Promise<Response>>>>;
  /** Shown on the home page to people who have the permission. A card that fails or takes over 2 seconds is left out. */
  homeCard?: { needs: Capability; load: (props: HomeCardProps) => Promise<HomeCard> };
};

type JobStep = (payload: Record<string, unknown>) => Promise<void>;

export type ModuleServices = {
  mcpTools?: () => Omit<McpToolDefinition, "module">[];
  /**
   * By the kind of the job. A job that comes due while the module is off is removed: cancel runs instead of run.
   * With everyHours (1 or more), the app adds the job at the first start and then again after that many hours. After a failure, it adds
   * the job again after 1 hour. A job that runs for over 15 minutes can start a second time, so make run safe to repeat.
   */
  jobs?: Record<string, { run: JobStep; cancel?: JobStep; everyHours?: number }>;
  /** Runs once at each start of the app while the module is on. */
  start?: () => Promise<void>;
};

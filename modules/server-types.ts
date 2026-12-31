// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { ReactNode } from "react";
import type { McpToolDefinition } from "@/src/server/mcp/registry";
import type { Actor } from "@/src/server/types";
import type { Locale } from "@/src/shared/locale";

type Params = Record<string, string>;
export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type PublicPageProps = { locale: Locale; params: Params; searchParams: Record<string, string | string[] | undefined> };
export type PageProps = PublicPageProps & { actor: Actor };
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
};

type JobStep = (payload: Record<string, unknown>) => Promise<void>;

export type ModuleServices = {
  mcpTools?: () => Omit<McpToolDefinition, "module">[];
  /** By the kind of the job. A job that comes due while the module is off is removed: cancel runs instead of run. */
  jobs?: Record<string, { run: JobStep; cancel?: JobStep }>;
  /** Runs once at each start of the app while the module is on. */
  start?: () => Promise<void>;
};

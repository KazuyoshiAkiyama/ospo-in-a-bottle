// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ensureBootstrapped } from "./bootstrap";
import { AppError } from "./errors";
import { actorForViewer, actorFromSession, resolveAuthMode } from "./session";
import type { Actor } from "./types";

export async function getOptionalActor(): Promise<Actor | null> {
  await ensureBootstrapped();
  if (resolveAuthMode() === "cursor") {
    const headerList = await headers();
    const { getIdentity } = (await import("../../cursor/identity.js")) as {
      getIdentity: (input: unknown) => Promise<{
        verified?: boolean;
        kind?: string;
        sub?: string;
        stage?: string;
        email?: string;
        name?: string;
      }>;
    };
    const identity = await getIdentity(headerList);
    if (!identity?.verified || identity.kind === "key") return null;
    try {
      return await actorForViewer({
        sub: String(identity.sub),
        stage: identity.stage === "preview" ? "preview" : "production",
        email: identity.email,
        name: identity.name,
      });
    } catch (error) {
      if (error instanceof AppError && error.status < 500) return null;
      throw error;
    }
  }
  const jar = await cookies();
  const sessionId = jar.get("ospo_session")?.value;
  if (!sessionId) return null;
  return actorFromSession(sessionId);
}

export async function requireActor(): Promise<Actor> {
  const actor = await getOptionalActor();
  if (!actor) redirect("/login");
  return actor;
}

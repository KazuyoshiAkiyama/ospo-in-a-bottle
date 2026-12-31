// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ensureBootstrapped } from "./bootstrap";
import { actorFromSession } from "./session";
import type { Actor } from "./types";

export async function getOptionalActor(): Promise<Actor | null> {
  await ensureBootstrapped();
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

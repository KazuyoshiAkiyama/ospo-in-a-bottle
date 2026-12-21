import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ensureBootstrapped } from "./bootstrap";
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
        appVisibility?: string;
        teamRole?: string;
      }>;
    };
    const identity = await getIdentity(headerList);
    if (!identity?.verified || identity.kind === "key") return null;
    return actorForViewer({
      sub: String(identity.sub),
      stage: identity.stage === "preview" ? "preview" : "production",
      email: identity.email,
      name: identity.name,
      ownerAdmin: identity.appVisibility === "private" || identity.teamRole === "admin",
    });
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

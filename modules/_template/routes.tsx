// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { requireCapability } from "@/src/server/authorize";
import { json } from "@/src/server/http";
import type { Actor } from "@/src/server/types";
import type { Capability } from "@/src/shared/capabilities";
import type { ApiContext, ModuleRoutes, PageProps } from "../server-types";
import { text } from "./text";

// In a registered module, delete the cast: Capability then includes the permissions of the manifest.
const READ = "template.read" as Capability;

function requireReader(actor: Actor): void {
  requireCapability(actor, READ, "ひな型を見る権限がありません");
}

async function helloPage({ actor, locale, params }: PageProps) {
  requireReader(actor);
  const t = text(locale);
  return (
    <>
      <h1>{t.title}</h1>
      <section className="card">
        <p>{t.hello(params.name ?? actor.name)}</p>
      </section>
    </>
  );
}

async function readName(_request: Request, { actor }: ApiContext) {
  requireReader(actor);
  return json({ name: actor.name });
}

export const routes: ModuleRoutes = {
  pages: { "/template": helloPage, "/template/:name": helloPage },
  api: { "/api/template": { GET: readName } },
};

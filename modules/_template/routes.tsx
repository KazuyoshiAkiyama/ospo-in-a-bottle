// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { requireCapability } from "@/src/server/authorize";
import { json } from "@/src/server/http";
import type { Actor } from "@/src/server/types";
import type { ApiContext, HomeCardProps, ModuleRoutes, PageProps } from "../server-types";
import { READ } from "./permission";
import { text } from "./text";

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

async function homeCard({ actor, locale }: HomeCardProps) {
  const t = text(locale);
  return { title: t.title, empty: t.empty, items: [{ title: t.hello(actor.name), text: t.weekly, href: "/template" }], href: "/template" };
}

async function readName(_request: Request, { actor }: ApiContext) {
  requireReader(actor);
  return json({ name: actor.name });
}

export const routes: ModuleRoutes = {
  pages: { "/template": helloPage, "/template/:name": helloPage },
  api: { "/api/template": { GET: readName } },
  homeCard: { needs: READ, load: homeCard },
};

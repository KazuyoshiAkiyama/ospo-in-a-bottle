// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { notFound } from "next/navigation";
import { routeOf } from "@/modules/manifests";
import { moduleRoutes } from "@/modules/routes";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ path: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ModulePage({ params, searchParams }: Props) {
  // Next.js gives pages the encoded parts of a path, but gives route handlers the decoded ones.
  const hit = routeOf("pages", (await params).path.map((part) => decodeURIComponent(part)));
  const routes = hit && moduleRoutes[hit.id];
  if (!routes) notFound();
  const props = { locale: await getLocale(), params: hit.params, searchParams: await searchParams };
  const open = routes.publicPages?.[hit.route];
  if (open) return open(props);
  const page = routes.pages[hit.route];
  if (!page) notFound();
  return guardedPage(props.locale, async () => page({ ...props, actor: await requireActor() }));
}

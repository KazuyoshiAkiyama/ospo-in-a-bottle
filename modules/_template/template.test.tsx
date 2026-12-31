// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { Actor } from "@/src/server/types";
import { routes } from "./routes";

function actor(...capabilities: string[]): Actor {
  return { id: "1", name: "Hana", email: "hana@example.com", department: "", roles: [], capabilities: new Set(capabilities) } as unknown as Actor;
}

test("the page greets a person who has the permission, in both languages", async () => {
  const page = routes.pages["/template"]!;
  const reader = actor("template.read");
  assert.match(renderToStaticMarkup(await page({ actor: reader, locale: "ja", params: {}, searchParams: {} })), /こんにちは、Hanaさん/);
  assert.match(renderToStaticMarkup(await page({ actor: reader, locale: "en", params: {}, searchParams: {} })), /Hello, Hana/);
});

test("the home card greets the person and links to the page", async () => {
  const card = await routes.homeCard!.load({ actor: actor("template.read"), locale: "en" });
  assert.deepEqual(card.items.map(({ title, href }) => [title, href]), [["Hello, Hana", "/template"]]);
});

test("the page and the API refuse a person without the permission", async () => {
  await assert.rejects(routes.pages["/template"]!({ actor: actor(), locale: "ja", params: {}, searchParams: {} }), { status: 403 });
  await assert.rejects(routes.api["/api/template"]!.GET!(new Request("http://portal.test/api/template"), { actor: actor(), params: {} }), { status: 403 });
});

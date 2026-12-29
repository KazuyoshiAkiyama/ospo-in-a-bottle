// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { POST as transitionRoute } from "../app/api/applications/[id]/transition/route";
import { getApplication } from "../src/server/applications";
import { applyToEvent, recommendEvent } from "../src/server/events";
import { createSession } from "../src/server/session";
import { getSettings, updateSettings } from "../src/server/settings";
import type { DemoUserKey } from "../src/server/users";
import { actorOf, resetDb } from "./helpers";

const TYPES = [
  ["event_attendance", { purpose: "社内の公開手順に活かします。" }],
  ["event_talk", { talkTitle: "窓口の作り方", abstract: "経路を変える話です。" }],
  ["sponsorship", { kind: "sponsor", purpose: "協賛です。" }],
] as const;

beforeEach(async () => {
  await resetDb();
  await updateSettings({ ...(await getSettings()), demoMode: false });
});

async function submitted(type: (typeof TYPES)[number][0], data: Record<string, unknown>): Promise<string> {
  const event = await recommendEvent({
    actor: actorOf("sato"),
    title: "開発者会議",
    url: "https://example.com/devconf",
    startsOn: "2026-09-12",
    endsOn: "2026-09-13",
    location: "京都",
    organizer: "example",
  });
  return (await applyToEvent({ actor: actorOf("tanaka"), eventId: event.id, type, submit: true, data })).id;
}

/** Sends the button of the screen through the API route, as the browser does. */
async function press(user: DemoUserKey, id: string, action: string, comment = "") {
  const { lockVersion } = await getApplication(actorOf(user), id);
  const response = await transitionRoute(
    new Request(`http://localhost/api/applications/${id}/transition`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost", host: "localhost", cookie: `ospo_session=${await createSession(actorOf(user).id)}` },
      body: JSON.stringify({ action, comment, lockVersion }),
    }),
    { params: Promise.resolve({ id }) },
  );
  return { status: response.status, body: (await response.json()) as { status?: string; code?: string } };
}

async function buttons(user: DemoUserKey, id: string, locale: "ja" | "en"): Promise<string[]> {
  Object.assign(globalThis, { React }); // tsx compiles the components to React.createElement
  const { DecisionBar } = await import("../components/decision-bar");
  const { LocaleProvider } = await import("../components/locale");
  const { actions, lockVersion } = await getApplication(actorOf(user), id);
  const bar = React.createElement(DecisionBar, { id, lockVersion, actions: actions as never });
  const html = renderToStaticMarkup(
    React.createElement(AppRouterContext.Provider, { value: {} as never }, React.createElement(LocaleProvider, { locale, children: bar })),
  );
  return [...html.matchAll(/<button class="btn[^>]*>(.*?)<\/button>/g)].map((match) => match[1].replace(/<svg.*?<\/svg>/g, "").trim());
}

for (const [type, data] of TYPES) {
  test(`${type}: OSPO が法務へ回し、法務の承認のあと、申請者が事後報告をして完了する`, async () => {
    const id = await submitted(type, data);
    assert.equal((await press("suzuki", id, "approve")).body.status, "ospo_review");
    assert.deepEqual(await buttons("sato", id, "ja"), ["承認", "法務へ回す", "差戻し", "却下"]);
    assert.deepEqual(await press("sato", id, "to_legal"), { status: 200, body: { status: "legal_review", warning: null } });
    assert.equal((await press("takahashi", id, "approve")).body.status, "approved");
    assert.deepEqual(await buttons("tanaka", id, "ja"), ["報告して完了する"]);
    assert.deepEqual(await buttons("tanaka", id, "en"), ["Report and complete"]);
    assert.equal((await press("tanaka", id, "report")).body.code, "comment_required");
    assert.equal((await press("tanaka", id, "report", "参加し、手順を共有しました。")).body.status, "completed");
  });
}

test("法務へ回せるのは OSPO の段階を判断できる人だけで、報告できるのは申請者だけ", async () => {
  const id = await submitted(...TYPES[0]);
  await press("suzuki", id, "approve");
  assert.equal((await press("suzuki", id, "to_legal")).status, 403);
  await press("sato", id, "approve");
  assert.equal((await press("suzuki", id, "report", "代わりに報告します。")).status, 403);
  assert.equal((await getApplication(actorOf("tanaka"), id)).status, "approved");
});

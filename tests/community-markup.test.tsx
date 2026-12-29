// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("一覧のカードはそれ自体がリンクなので、本文のリンクは文字だけを出す", async () => {
  Object.assign(globalThis, { React }); // tsx compiles the components to React.createElement
  const { CommunityMarkdown } = await import("../components/community-markdown");
  const html = (linked?: boolean) => renderToStaticMarkup(React.createElement(CommunityMarkdown, { source: "[手順](https://example.com/a) を見る", linked }));
  assert.match(html(), /<a href="https:\/\/example.com\/a"/);
  assert.doesNotMatch(html(false), /<a /);
  assert.match(html(false), /手順 を見る/);
});

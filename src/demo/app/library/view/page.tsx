// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Suspense } from "react";
import { DemoContentArticleView } from "@/src/demo/views-content";

export default function Page() {
  return (
    <Suspense>
      <DemoContentArticleView kind="library" />
    </Suspense>
  );
}

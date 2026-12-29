// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Suspense } from "react";
import { DemoEventDetailView } from "@/src/demo/event-views";

export default function DemoEventQueryPage() {
  return (
    <Suspense>
      <DemoEventDetailView />
    </Suspense>
  );
}

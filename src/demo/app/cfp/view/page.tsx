// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Suspense } from "react";
import { DemoCfpView } from "@/src/demo/event-views";

export default function DemoCfpQueryPage() {
  return (
    <Suspense>
      <DemoCfpView />
    </Suspense>
  );
}

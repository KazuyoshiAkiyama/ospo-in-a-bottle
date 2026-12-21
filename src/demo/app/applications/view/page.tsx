// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Suspense } from "react";
import { ApplicationDetailView } from "@/src/demo/views-core";

export default function DemoApplicationQueryPage() {
  return (
    <Suspense>
      <ApplicationDetailView />
    </Suspense>
  );
}

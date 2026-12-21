// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Suspense } from "react";
import { TicketDetailView } from "@/src/demo/views-catalog";

export default function DemoTicketQueryPage() {
  return (
    <Suspense>
      <TicketDetailView />
    </Suspense>
  );
}

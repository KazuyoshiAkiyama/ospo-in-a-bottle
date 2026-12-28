// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Suspense } from "react";
import { DemoCommunityTimeline } from "@/src/demo/community-view";

export default function DemoCommunityPage() {
  return (
    <Suspense>
      <DemoCommunityTimeline />
    </Suspense>
  );
}

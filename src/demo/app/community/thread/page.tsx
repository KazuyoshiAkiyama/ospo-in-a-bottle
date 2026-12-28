// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Suspense } from "react";
import { DemoCommunityThread } from "@/src/demo/community-view";

export default function DemoCommunityThreadPage() {
  return (
    <Suspense>
      <DemoCommunityThread />
    </Suspense>
  );
}

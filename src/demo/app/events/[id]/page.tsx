// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Suspense } from "react";
import { SEED_EVENT_IDS } from "@/src/demo/seed";
import { DemoEventDetailView } from "@/src/demo/event-views";

export function generateStaticParams() {
  return SEED_EVENT_IDS.map((id) => ({ id }));
}

export default async function DemoEventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <DemoEventDetailView id={id} />
    </Suspense>
  );
}

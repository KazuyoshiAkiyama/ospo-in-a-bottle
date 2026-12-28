// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Suspense } from "react";
import { SEED_CFP_IDS } from "@/src/demo/seed";
import { DemoCfpView } from "@/src/demo/event-views";

export function generateStaticParams() {
  return SEED_CFP_IDS.map((id) => ({ id }));
}

export default async function DemoCfpPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <DemoCfpView id={id} />
    </Suspense>
  );
}

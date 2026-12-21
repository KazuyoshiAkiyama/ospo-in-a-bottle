// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Suspense } from "react";
import { SEED_APPLICATION_IDS } from "@/src/demo/seed";
import { ApplicationDetailView } from "@/src/demo/views-core";

export function generateStaticParams() {
  return SEED_APPLICATION_IDS.map((id) => ({ id }));
}

export default async function DemoApplicationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <ApplicationDetailView id={id} />
    </Suspense>
  );
}

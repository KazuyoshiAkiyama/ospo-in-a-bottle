// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Suspense } from "react";
import { SEED_TICKET_IDS } from "@/src/demo/seed";
import { TicketDetailView } from "@/src/demo/views-catalog";

export function generateStaticParams() {
  return SEED_TICKET_IDS.map((id) => ({ id }));
}

export default async function DemoTicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <TicketDetailView id={id} />
    </Suspense>
  );
}

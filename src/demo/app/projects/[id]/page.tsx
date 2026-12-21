// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { SEED_PROJECT_IDS } from "@/src/demo/seed";
import { ProjectDetailView } from "@/src/demo/views-catalog";

export function generateStaticParams() {
  return SEED_PROJECT_IDS.map((id) => ({ id }));
}

export default async function DemoProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjectDetailView id={id} />;
}

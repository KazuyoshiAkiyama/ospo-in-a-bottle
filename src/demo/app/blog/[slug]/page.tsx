// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Suspense } from "react";
import { STARTER_BLOG_POSTS } from "@/src/shared/article-starters";
import { DemoContentArticleView } from "@/src/demo/views-content";

export function generateStaticParams() {
  return STARTER_BLOG_POSTS.map((item) => ({ slug: item.slug }));
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <Suspense>
      <DemoContentArticleView kind="blog" slug={slug} />
    </Suspense>
  );
}

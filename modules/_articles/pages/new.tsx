// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { ContentEditor } from "@/modules/_articles/components/content-editor";
import type { PageProps } from "@/modules/server-types";
import { can, requireCapability } from "@/src/server/authorize";
import type { ArticleKind } from "../articles";

export const newPage = (kind: ArticleKind) => async ({ actor }: PageProps) => {
  requireCapability(actor, `${kind}.write`, "記事を書く権限がありません");
  return <ContentEditor kind={kind} staff={can(actor, `${kind}.publish`)} />;
};

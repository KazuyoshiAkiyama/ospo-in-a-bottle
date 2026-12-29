// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Capability } from "../shared/capabilities";
import { AppError } from "./errors";
import type { Actor } from "./types";

export function can(actor: Pick<Actor, "capabilities">, capability: Capability): boolean {
  return actor.capabilities.has(capability);
}

/** For changes of accounts, roles, and permissions. */
export function requireDirectChange(actor: Pick<Actor, "id" | "realUserId" | "stage">): void {
  if (actor.stage === "preview") {
    throw new AppError("プレビューでは変更できません。公開された画面で操作してください。", 403, "preview_readonly");
  }
  if (actor.realUserId !== actor.id) {
    throw new AppError("利用者を切り替えている間は、アカウントと権限を変えられません", 403, "forbidden");
  }
}

export function requireCapability(actor: Pick<Actor, "capabilities">, capability: Capability, message: string): void {
  if (!can(actor, capability)) throw new AppError(message, 403, "forbidden");
}

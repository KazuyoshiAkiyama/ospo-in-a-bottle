// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Capability } from "../shared/capabilities";
import { AppError } from "./errors";
import type { Actor } from "./types";

export function can(actor: Pick<Actor, "capabilities">, capability: Capability): boolean {
  return actor.capabilities.has(capability);
}

export function requireCapability(actor: Pick<Actor, "capabilities">, capability: Capability, message: string): void {
  if (!can(actor, capability)) throw new AppError(message, 403, "forbidden");
}

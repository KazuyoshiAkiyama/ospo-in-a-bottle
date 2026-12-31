// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { externalManifests } from "../../modules/manifests";
import { safeNotify } from "../plugins";
import type { NotifyEvent } from "../plugins/types";
import { moduleEnabled } from "./modules";

/**
 * The kind must be in the notices of a manifest. Does nothing while that module is off. Inside withTransaction, this never returns.
 * A capability reaches the people who have it through a role other than admin, or through a grant to one person. The baseline reaches nobody.
 */
export async function sendModuleNotice(kind: string, event: Omit<NotifyEvent, "title">): Promise<void> {
  const owner = externalManifests.find(({ notices }) => Object.hasOwn(notices, kind));
  if (!owner) throw new Error(`add ${kind} to notices in the manifest of the module`);
  if (moduleEnabled(owner.id)) await safeNotify({ ...event, title: owner.notices[kind]!.ja });
}

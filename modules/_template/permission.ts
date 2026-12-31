// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Capability } from "@/src/shared/capabilities";

// After you register the module, delete the cast: Capability then includes the permissions of the manifest.
export const READ = "template.read" as Capability;

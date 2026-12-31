// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { sendModuleNotice } from "@/src/server/module-notices";
import type { ModuleServices } from "../server-types";
import { READ } from "./permission";
import { TEXT } from "./text";

async function sendWeeklyNotice() {
  await sendModuleNotice("template-weekly", { capability: READ, body: TEXT.ja.weekly, href: "/template" });
}

export const services: ModuleServices = {
  jobs: { "template-weekly": { run: sendWeeklyNotice, everyHours: 24 * 7 } },
};

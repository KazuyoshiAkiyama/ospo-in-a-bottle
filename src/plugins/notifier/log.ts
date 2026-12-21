// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Notifier, NotifyEvent } from "../types";
import { saveNotification } from "./store";

export const logNotifier: Notifier = {
  id: "log",
  async notify(event: NotifyEvent): Promise<void> {
    console.log(`[notify] ${event.title}: ${event.body}`);
    await saveNotification(event);
  },
};

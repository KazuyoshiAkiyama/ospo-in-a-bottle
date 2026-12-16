import { randomUUID } from "node:crypto";
import { sql } from "../../server/db";
import type { Notifier, NotifyEvent } from "../types";

export const logNotifier: Notifier = {
  id: "log",
  async notify(event: NotifyEvent): Promise<void> {
    console.log(`[notify] ${event.title}: ${event.body}`);
    await sql(
      `insert into notifications (id, user_id, role, title, body, href) values ($1, $2, $3, $4, $5, $6)`,
      [randomUUID(), event.userId ?? null, event.role ?? null, event.title, event.body, event.href ?? null],
    );
  },
};

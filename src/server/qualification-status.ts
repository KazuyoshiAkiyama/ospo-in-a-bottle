// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { appendAudit } from "./audit";
import type { Queryable } from "./db";
import { moduleEnabled } from "./modules";
import type { NotifyEvent } from "../plugins/types";
import type { Actor } from "./types";

export function validOn(date: "$1" | "$2"): string {
  return `status = 'qualified' and suspended_at is null and expires_at::date >= ${date}::date`;
}

export async function suspendQualifications(
  tx: Queryable,
  input: { actor: Actor; userId: string; trainingRecordId: string; reason: string; today: string },
): Promise<{ suspended: number; notices: NotifyEvent[] }> {
  const rows = await tx.query<{ id: string }>(
    `update qualifications set suspended_at = $3, suspended_by = $4, suspend_reason = $5, lock_version = lock_version + 1, updated_at = now()
     where developer_id = $1 and ${validOn("$2")} returning id`,
    [input.userId, input.today, new Date().toISOString(), input.actor.id, input.reason],
  );
  for (const { id } of rows) {
    await appendAudit(tx, {
      entityType: "qualification",
      entityId: id,
      actorUserId: input.actor.id,
      action: "suspend",
      fromStatus: "qualified",
      toStatus: "suspended",
      comment: input.reason,
      payload: { trainingRecordId: input.trainingRecordId },
    });
  }
  const told = moduleEnabled("requests") ? rows : [];
  return {
    suspended: rows.length,
    notices: told.map(({ id }) => ({ userId: input.userId, title: "貢献者資格が停止されました", body: "必須研修の受講記録が取り消されました。", href: `/qualifications/${id}` })),
  };
}
